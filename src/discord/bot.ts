import {
  ActionRowBuilder,
  ActivityType,
  ButtonBuilder,
  ButtonStyle,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type GuildMember,
  type Interaction,
  type MessageCreateOptions,
  type MessageMentionOptions,
  type ModalSubmitInteraction,
  type TextChannel,
} from 'discord.js';

import {Message} from '../interfaces/types';
import analytics from '../services/analytics';
import database from '../services/database';
import events from '../services/events';
import messages from '../services/messages';
import nationSearch from '../services/nationSearch';
import state from '../services/state';
import {lockSummary} from '../utilities/locks';
import {templateReadiness} from '../utilities/templates';
import {DiscordSettings, loadDiscordSettings} from './config';
import {TransmissionNotice, isNotifiable, nationLink, nationLinksList, failuresText, summarize, toNotice} from './format';
import {TransmissionBatcher} from './batcher';
import {pingMention} from './pings';

const ORANGE = 0xff6b1a;
const GOOD = 0x8fe3b0;
const BAD = 0xff5a3c;
const GRAY = 0x828891;

export const COMMAND_DEFINITIONS = [
  new SlashCommandBuilder()
      .setName('status')
      .setDescription('Relay state, queue, locks, and 24-hour totals'),
  new SlashCommandBuilder()
      .setName('analytics')
      .setDescription('Sends, opens, clicks, campaigns, and API quota'),
  new SlashCommandBuilder()
      .setName('queue')
      .setDescription('Show the current send queue'),
  new SlashCommandBuilder()
      .setName('sweep')
      .setDescription('Run a nation sweep now (admin)'),
  new SlashCommandBuilder()
      .setName('relay')
      .setDescription('Turn the relay on or off (admin)')
      .addStringOption((option) => option
          .setName('state')
          .setDescription('Desired relay state')
          .setRequired(true)
          .addChoices({name: 'On', value: 'on'}, {name: 'Off', value: 'off'})),
  new SlashCommandBuilder()
      .setName('clearqueue')
      .setDescription('Drop every queued nation (admin)'),
  new SlashCommandBuilder()
      .setName('pings')
      .setDescription('Opt in or out of recruitment pings')
      .addStringOption((option) => option
          .setName('state')
          .setDescription('Ping role membership')
          .setRequired(true)
          .addChoices({name: 'On', value: 'on'}, {name: 'Off', value: 'off'})),
  new SlashCommandBuilder()
      .setName('settings')
      .setDescription('Open the Lazarus settings panel (admin)'),
  new SlashCommandBuilder()
      .setName('editor')
      .setDescription('Edit a subject and message HTML in a modal (admin)')
      .addStringOption((option) => option
          .setName('template')
          .setDescription('Template slot when multi-template is on')
          .setRequired(false)
          .addChoices(
              {name: 'RM1', value: 'rm1'},
              {name: 'RM2', value: 'rm2'},
              {name: 'RM3', value: 'rm3'},
          )),
  new SlashCommandBuilder()
      .setName('templates')
      .setDescription('Show the three template slots and readiness (admin)'),
  new SlashCommandBuilder()
      .setName('test')
      .setDescription('Send a real test message and start its cooldown (admin)')
      .addIntegerOption((option) => option
          .setName('nation_id')
          .setDescription('Politics & War nation id')
          .setRequired(true)
          .setMinValue(1))
      .addBooleanOption((option) => option
          .setName('confirm')
          .setDescription('Confirm that this sends a real message')
          .setRequired(true))
      .addStringOption((option) => option
          .setName('nation_name')
          .setDescription('Display name used in the message tokens')
          .setRequired(false))
      .addStringOption((option) => option
          .setName('leader_name')
          .setDescription('Leader name used in the message tokens')
          .setRequired(false))
      .addStringOption((option) => option
          .setName('template')
          .setDescription('Template slot when multi-template is on')
          .setRequired(false)
          .addChoices(
              {name: 'RM1', value: 'rm1'},
              {name: 'RM2', value: 'rm2'},
              {name: 'RM3', value: 'rm3'},
          )),
  new SlashCommandBuilder()
      .setName('help')
      .setDescription('List Lazarus commands and notification modes'),
].map((command) => command.toJSON());

function truncate(value: string, length = 1024): string {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

function duration(ms: number): string {
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))} s`;

  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  return `${(minutes / 60).toFixed(minutes % 60 === 0 ? 0 : 1)} h`;
}

function maskKey(apiKey: string): string {
  if (!apiKey) return 'not set';
  return apiKey.length <= 4 ? '••••' : `••••${apiKey.slice(-4)}`;
}

class LazarusDiscordBot {
  private client: Client | null = null;
  private settings: DiscordSettings | null = null;
  private channel: TextChannel | null = null;
  private batcher: TransmissionBatcher | null = null;
  private analyticsTimer: NodeJS.Timeout | null = null;

  async start(): Promise<void> {
    this.settings = loadDiscordSettings();

    if (!this.settings) {
      console.log('[discord] disabled (no DISCORD_TOKEN)');
      return;
    }

    this.batcher = new TransmissionBatcher(
        this.settings.batchWindowMs,
        (items) => void this.postBatch(items),
    );

    events.on('transmission', this.onTransmission);

    const client = new Client({intents: [GatewayIntentBits.Guilds]});
    this.client = client;

    client.once(Events.ClientReady, (ready) => void this.onReady(ready));
    client.on(Events.InteractionCreate, (interaction) => void this.onInteraction(interaction));
    client.on(Events.Error, (error) => console.error('[discord] client error:', error.message));

    try {
      await client.login(this.settings.token);
    } catch (error) {
      console.error('[discord] login failed:', (error as Error).message);
      client.destroy();
      this.client = null;
    }
  }

  stop(): void {
    events.off('transmission', this.onTransmission);
    this.batcher?.stop();

    if (this.analyticsTimer) clearInterval(this.analyticsTimer);
    this.analyticsTimer = null;

    this.client?.destroy();
    this.client = null;
  }

  private onTransmission = (message: Message): void => {
    if (!this.settings || !this.channel || this.settings.notify === 'off') return;

    const notice = toNotice(message);
    if (!isNotifiable(notice)) return;

    if (this.settings.notify === 'all') {
      void this.postSingle(notice);
      return;
    }

    this.batcher?.add(notice);
  };

  private async onReady(client: Client<true>): Promise<void> {
    console.log(`[discord] ${client.user.tag} online`);

    client.user.setActivity('the Cerberus recruitment feed', {type: ActivityType.Watching});

    if (this.settings?.channelId) {
      const channel = await client.channels.fetch(this.settings.channelId).catch(() => null);

      if (channel?.isTextBased()) {
        this.channel = channel as TextChannel;
      } else {
        console.error(`[discord] channel ${this.settings.channelId} not found or not text`);
      }
    } else {
      console.warn('[discord] no DISCORD_CHANNEL_ID; notifications and reports are disabled');
    }

    if (!this.settings?.adminRoleIds.length && !this.settings?.adminUserIds.length) {
      console.warn('[discord] no admin roles/users configured; only the guild owner can manage');
    }

    if (this.settings) {
      await this.resolvePingRole(client);
    }

    await this.registerCommands(client);
    this.startAnalyticsLoop();
  }

  /**
   * Resolve a ping role by id, then by name. If neither exists and the bot can
   * manage roles, create a mentionable "Recruitment Pings" role.
   */
  private async resolvePingRole(client: Client<true>): Promise<void> {
    const settings = this.settings;
    if (!settings) return;

    const guild = settings.guildId ?
      client.guilds.cache.get(settings.guildId) :
      client.guilds.cache.first();

    if (!guild) {
      console.warn('[discord] no guild available for a ping role');
      return;
    }

    let role = settings.pingRoleId ?
      (guild.roles.cache.get(settings.pingRoleId) ??
        await guild.roles.fetch(settings.pingRoleId).catch(() => null)) :
      null;

    if (!role) {
      role = guild.roles.cache.find((candidate) => candidate.name === settings.pingRoleName) ?? null;
    }

    if (!role) {
      const me = guild.members.me ?? await guild.members.fetchMe();

      if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
        console.warn(
            `[discord] no "${settings.pingRoleName}" role and no Manage Roles permission; ` +
            'create the role or set DISCORD_PING_ROLE_ID',
        );
        return;
      }

      role = await guild.roles.create({
        name: settings.pingRoleName,
        mentionable: true,
        reason: 'Lazarus recruitment pings',
      }).catch((error) => {
        console.error('[discord] could not create the ping role:', error.message);
        return null;
      });
    }

    if (role) {
      settings.pingRoleId = role.id;
      console.log(`[discord] ping role @${role.name} (${role.id})`);
    }
  }

  private async registerCommands(client: Client<true>): Promise<void> {
    try {
      if (!client.application) return;

      if (this.settings?.guildId) {
        await client.application.commands.set(COMMAND_DEFINITIONS, this.settings.guildId);
      } else {
        await client.application.commands.set(COMMAND_DEFINITIONS);
      }

      console.log('[discord] slash commands registered');
    } catch (error) {
      console.error('[discord] command registration failed:', (error as Error).message);
    }
  }

  private startAnalyticsLoop(): void {
    const interval = this.settings?.analyticsIntervalMs ?? 0;
    if (!this.channel || interval <= 0) return;

    this.analyticsTimer = setInterval(() => {
      void this.postAnalytics();
    }, interval);
    this.analyticsTimer.unref?.();
  }

  // ------------------------------------------------------------ notifications

  private notificationOptions(embed: EmbedBuilder, onlyTests: boolean): MessageCreateOptions {
    const roleId = this.settings?.pingRoleId;
    const mention = pingMention(roleId, state.config.discordPingsEnabled, onlyTests);
    const allowedMentions: MessageMentionOptions = mention && roleId ?
      {roles: [roleId]} :
      {parse: []};

    return {
      content: mention ?? undefined,
      embeds: [embed],
      allowedMentions,
    };
  }

  private async postSingle(notice: TransmissionNotice): Promise<void> {
    if (!this.channel) return;

    const embed = new EmbedBuilder()
        .setColor(notice.ok ? (notice.test ? GRAY : GOOD) : BAD)
        .setTitle(notice.ok ?
          (notice.test ? 'Test transmission delivered' : 'Transmission delivered') :
          'Transmission failed')
        .addFields(
            {name: 'Nation', value: `${nationLink(notice.nation, notice.nationId)} (#${notice.nationId})`, inline: true},
            {name: 'Leader', value: notice.leader, inline: true},
            {name: 'Mode', value: notice.test ? 'Test' : 'Recruitment', inline: true},
        )
        .setFooter({text: 'Lazarus · Cerberus Network'})
        .setTimestamp(notice.time);

    if (!notice.ok && notice.error) {
      embed.addFields({name: 'Reason', value: truncate(notice.error)});
    }

    if (notice.templateName) {
      embed.addFields({name: 'Template', value: notice.templateName, inline: true});
    }

    await this.channel.send(this.notificationOptions(embed, notice.test)).catch((error) => {
      console.error('[discord] could not post notification:', error.message);
    });
  }

  private async postBatch(items: TransmissionNotice[]): Promise<void> {
    if (!this.channel) return;
    if (items.length === 1) {
      await this.postSingle(items[0]);
      return;
    }

    const summary = summarize(items);
    const embed = new EmbedBuilder()
        .setColor(summary.failed > 0 ? ORANGE : GOOD)
        .setTitle(`Batch complete — ${summary.ok} sent${summary.failed > 0 ? `, ${summary.failed} failed` : ''}`)
        .addFields(
            {name: 'Sent', value: String(summary.ok), inline: true},
            {name: 'Failed', value: String(summary.failed), inline: true},
            {name: 'Tests', value: String(summary.tests), inline: true},
            {name: `Nations (${summary.nations.length})`, value: truncate(nationLinksList(summary.nations))},
        )
        .setFooter({text: 'Lazarus · Cerberus Network'})
        .setTimestamp();

    if (summary.failed > 0) {
      embed.addFields({name: 'Failures', value: truncate(failuresText(summary.failures))});
    }

    if (summary.templates.length > 0) {
      embed.addFields({
        name: 'Templates',
        value: truncate(summary.templates
            .map((template) => `${template.name}: ${template.count}`)
            .join('\n')),
      });
    }

    const onlyTests = summary.total > 0 && summary.tests === summary.total;
    await this.channel.send(this.notificationOptions(embed, onlyTests)).catch((error) => {
      console.error('[discord] could not post batch:', error.message);
    });
  }

  private async postAnalytics(): Promise<void> {
    if (!this.channel) return;

    const embed = await this.analyticsEmbed();
    await this.channel.send({embeds: [embed]}).catch((error) => {
      console.error('[discord] could not post analytics:', error.message);
    });
  }

  // ------------------------------------------------------------------- embeds

  private telemetryText(): string {
    if (!state.config.analyticsEnabled) return 'Off';
    if (!state.config.behindProxy) return 'Suppressed — no proxy declaration';
    if (!state.hasPublicBaseUrl()) return 'Suppressed — public URL not reachable';
    return 'Active';
  }

  private async statusEmbed(): Promise<EmbedBuilder> {
    const messaged = await database
        .countMessagedSince(Date.now() - 24 * 60 * 60 * 1000)
        .catch(() => 0);
    const locks = lockSummary(state.config.messageHTML, state.config.messageSubject);
    const sweep = state.lastSweep;
    const readiness = templateReadiness(state.config.templates);
    const blocked = readiness.filter((entry) => !entry.ready);
    const templateValue = state.config.multiTemplateEnabled ?
      (blocked.length > 0 ? `${blocked.length} slot(s) blocked` : 'All slots ready') :
      (locks.count > 0 ? `${locks.count} lock(s) remaining` : 'Unlocked');

    return new EmbedBuilder()
        .setColor(state.isApplicationOn ? ORANGE : GRAY)
        .setTitle('Lazarus status')
        .addFields(
            {name: 'Relay', value: state.isApplicationOn ? 'ON' : 'OFF', inline: true},
            {name: 'Queue', value: String(messages.queueSize), inline: true},
            {name: 'Sent 24h', value: String(messaged), inline: true},
            {name: 'Template', value: templateValue, inline: true},
            {name: 'Multi', value: state.config.multiTemplateEnabled ? state.config.templateMode : 'off', inline: true},
            {name: 'Telemetry', value: this.telemetryText(), inline: true},
            {name: 'Last sweep', value: sweep.at ?
              `<t:${Math.floor(sweep.at / 1000)}:R> · ${sweep.found} found · ${sweep.queued} queued` :
              'No sweep yet', inline: true},
        )
        .setFooter({text: 'Lazarus · Cerberus Network'})
        .setTimestamp();
  }

  private async analyticsEmbed(): Promise<EmbedBuilder> {
    const [messaged, campaigns] = await Promise.all([
      database.countMessagedSince(Date.now() - 24 * 60 * 60 * 1000).catch(() => 0),
      analytics.listCampaigns().catch(() => []),
    ]);

    const queue = messages.queueSnapshot();
    const locks = lockSummary(state.config.messageHTML, state.config.messageSubject);
    const quota = state.apiQuota;
    const sweep = state.lastSweep;

    const campaignLines = campaigns.slice(-5).map((campaign) => {
      const clicks = campaign.links.reduce((total, link) => total + link.readCount, 0);
      return `**${campaign.name}** — ${campaign.sentCount} sent · ${campaign.messagePixel.readCount} opens · ${clicks} clicks`;
    }).join('\n') || 'No campaigns yet';

    const latest = campaigns[campaigns.length - 1];
    const templateLines = latest ? Object.entries(latest.templateSent ?? {}).map(([id, sent]) => {
      const name = state.config.templates.find((template) => template.id === id)?.name ?? id;
      return `${name}: ${sent}`;
    }).join(' · ') : '';

    return new EmbedBuilder()
        .setColor(ORANGE)
        .setTitle('Lazarus analytics')
        .addFields(
            {name: 'Relay', value: state.isApplicationOn ? 'ON' : 'OFF', inline: true},
            {name: 'Queue', value: String(queue.length), inline: true},
            {name: 'Sent 24h', value: String(messaged), inline: true},
            {name: 'API quota', value: quota.max > 0 ? `${quota.used} / ${quota.max}` : 'Unknown', inline: true},
            {name: 'Locks', value: String(locks.count), inline: true},
            {name: 'Telemetry', value: this.telemetryText(), inline: true},
            {name: 'Last sweep', value: sweep.at ?
              `<t:${Math.floor(sweep.at / 1000)}:R> · ${sweep.found} found · ${sweep.queued} queued` :
              'No sweep yet'},
            {name: 'Campaigns', value: truncate(campaignLines)},
            ...(templateLines ? [{name: 'Templates (latest)', value: truncate(templateLines)}] : []),
        )
        .setFooter({text: 'Lazarus · Cerberus Network'})
        .setTimestamp();
  }

  private settingsEmbed(): EmbedBuilder {
    const locks = lockSummary(state.config.messageHTML, state.config.messageSubject);
    const readiness = templateReadiness(state.config.templates);
    const templateLines = readiness
        .map((entry) => `${entry.ready ? '✓' : '✗'} ${entry.name}` +
          (entry.ready ? '' : ` — ${entry.issues.join(', ')}`))
        .join('\n');

    return new EmbedBuilder()
        .setColor(locks.count > 0 || readiness.some((entry) => !entry.ready) ? ORANGE : GOOD)
        .setTitle('Lazarus settings')
        .addFields(
            {name: 'Relay', value: state.isApplicationOn ? 'ON' : 'OFF', inline: true},
            {name: 'Template', value: locks.count > 0 ? `${locks.count} lock(s) remaining` : 'Unlocked', inline: true},
            {name: 'Multi-template', value: state.config.multiTemplateEnabled ?
              `On — ${state.config.templateMode}` :
              'Off', inline: true},
            {name: 'Telemetry', value: this.telemetryText(), inline: true},
            {name: 'Pings', value: !state.config.discordPingsEnabled ?
              'Off' :
              (this.settings?.pingRoleId ? `On — <@&${this.settings.pingRoleId}>` : 'On — role not set'), inline: true},
            {name: 'Templates', value: truncate(templateLines)},
            {name: 'API key', value: maskKey(state.config.apiKey), inline: true},
            {name: 'Alliance', value: `${state.config.allianceName}${state.config.allianceId ? ` (${state.config.allianceId})` : ''}`, inline: true},
            {name: 'Public URL', value: state.config.publicBaseUrl || 'not set', inline: true},
            {name: 'Subject', value: truncate(`\`${state.config.messageSubject}\``, 1024)},
            {name: 'Cadence', value: `Sweep ${duration(state.config.updatePeriodMilliseconds)} · queue ${duration(state.config.queueTime)}`},
        )
        .setFooter({text: 'Admin panel · Lazarus'})
        .setTimestamp();
  }

  private settingsComponents(): ActionRowBuilder<ButtonBuilder>[] {
    const first = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId('lz:relay')
            .setLabel(state.isApplicationOn ? 'Turn relay off' : 'Turn relay on')
            .setStyle(state.isApplicationOn ? ButtonStyle.Danger : ButtonStyle.Success),
        new ButtonBuilder()
            .setCustomId('lz:analytics')
            .setLabel(state.config.analyticsEnabled ? 'Turn telemetry off' : 'Turn telemetry on')
            .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId('lz:pings')
            .setLabel(state.config.discordPingsEnabled ? 'Turn pings off' : 'Turn pings on')
            .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId('lz:editor')
            .setLabel('Edit message')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId('lz:refresh')
            .setLabel('Refresh')
            .setStyle(ButtonStyle.Secondary),
    );

    const second = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId('lz:multi')
            .setLabel(state.config.multiTemplateEnabled ? 'Multi off' : 'Multi on')
            .setStyle(state.config.multiTemplateEnabled ? ButtonStyle.Danger : ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId('lz:mode')
            .setLabel(`Mode: ${state.config.templateMode}`)
            .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId('lz:edit:rm1').setLabel('Edit RM1').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId('lz:edit:rm2').setLabel('Edit RM2').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId('lz:edit:rm3').setLabel('Edit RM3').setStyle(ButtonStyle.Secondary),
    );

    return [first, second];
  }

  private queueEmbed(): EmbedBuilder {
    const queue = messages.queueSnapshot();

    if (queue.length === 0) {
      return new EmbedBuilder()
          .setColor(GRAY)
          .setTitle('Send queue')
          .setDescription('Empty.')
          .setTimestamp();
    }

    const lines = queue
        .slice(0, 10)
        .map((entry, index) =>
          `${index + 1}. **${entry.nation}** (#${entry.nation_id}) — ${entry.leader} — due <t:${Math.floor(entry.dueAt / 1000)}:R>`)
        .join('\n');

    return new EmbedBuilder()
        .setColor(ORANGE)
        .setTitle(`Send queue — ${queue.length}`)
        .setDescription(lines + (queue.length > 10 ? `\n+${queue.length - 10} more` : ''))
        .setTimestamp();
  }

  // -------------------------------------------------------------- interactions

  private async onInteraction(interaction: Interaction): Promise<void> {
    try {
      if (interaction.isChatInputCommand()) {
        await this.handleCommand(interaction);
      } else if (interaction.isButton() && interaction.customId.startsWith('lz:')) {
        await this.handleButton(interaction);
      } else if (interaction.isModalSubmit() && interaction.customId.startsWith('lz:editor-submit')) {
        await this.handleEditorSubmit(interaction);
      }
    } catch (error) {
      console.error('[discord] interaction failed:', error);

      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: 'Lazarus hit an error handling that.',
          flags: MessageFlags.Ephemeral,
        }).catch(() => undefined);
      }
    }
  }

  private isAdmin(interaction: Interaction): boolean {
    if (!interaction.inCachedGuild()) return false;

    const member = interaction.member as GuildMember | null;
    if (!member) return false;

    if (this.settings?.adminUserIds.includes(interaction.user.id)) return true;

    if (this.settings?.adminRoleIds.length) {
      return this.settings.adminRoleIds.some((roleId) => member.roles.cache.has(roleId));
    }

    return interaction.guild?.ownerId === interaction.user.id;
  }

  private async requireAdmin(interaction: Interaction): Promise<boolean> {
    if (this.isAdmin(interaction)) return true;

    if (interaction.isRepliable()) {
      await interaction.reply({
        content: 'Admin only. Set DISCORD_ADMIN_ROLE_IDS or DISCORD_ADMIN_USER_IDS, or ask the guild owner.',
        flags: MessageFlags.Ephemeral,
      });
    }

    return false;
  }

  private async handlePings(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!interaction.inCachedGuild()) {
      await interaction.reply({
        content: 'Use this in the server so Lazarus can manage the ping role.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const roleId = this.settings?.pingRoleId;
    if (!roleId) {
      await interaction.reply({
        content: 'Pings are not configured. Set `DISCORD_PING_ROLE_ID` and restart Lazarus.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const guild = interaction.guild;
    const role = guild.roles.cache.get(roleId) ??
      await guild.roles.fetch(roleId).catch(() => null);

    if (!role) {
      await interaction.reply({
        content: 'The configured ping role no longer exists. Ask an admin to update `DISCORD_PING_ROLE_ID`.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const me = guild.members.me ?? await guild.members.fetchMe();
    if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
      await interaction.reply({
        content: 'Lazarus needs the **Manage Roles** permission to opt you in or out.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (!role.editable) {
      await interaction.reply({
        content: 'That role is above Lazarus or managed by an integration. Ask an admin to move the bot role higher.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const on = interaction.options.getString('state', true) === 'on';
    const member = interaction.member as GuildMember;

    try {
      if (on) {
        await member.roles.add(role, 'Lazarus ping opt-in');
      } else {
        await member.roles.remove(role, 'Lazarus ping opt-out');
      }
    } catch (error) {
      await interaction.reply({
        content: `Could not update the role: ${(error as Error).message}`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const globalNote = state.config.discordPingsEnabled ? '' : ' Global pings are currently off.';

    await interaction.reply({
      content: `Pings **${on ? 'enabled' : 'disabled'}** for you.${globalNote}`,
      flags: MessageFlags.Ephemeral,
    });
  }

  private async handleCommand(interaction: ChatInputCommandInteraction): Promise<void> {
    const command = interaction.commandName;

    if (command === 'help') {
      await interaction.reply({embeds: [this.helpEmbed()], flags: MessageFlags.Ephemeral});
      return;
    }

    if (command === 'status') {
      await interaction.reply({embeds: [await this.statusEmbed()], flags: MessageFlags.Ephemeral});
      return;
    }

    if (command === 'pings') {
      await this.handlePings(interaction);
      return;
    }

    if (!(await this.requireAdmin(interaction))) return;

    switch (command) {
      case 'analytics': {
        await interaction.deferReply({flags: MessageFlags.Ephemeral});
        await interaction.editReply({embeds: [await this.analyticsEmbed()]});
        break;
      }

      case 'queue': {
        await interaction.reply({embeds: [this.queueEmbed()], flags: MessageFlags.Ephemeral});
        break;
      }

      case 'sweep': {
        await interaction.deferReply({flags: MessageFlags.Ephemeral});
        const result = await nationSearch.findNewNations({force: true});
        await interaction.editReply({
          content: result.ok ?
            `Sweep complete: ${result.found} found, ${result.queued} queued, ${result.cooldown} in cooldown.` :
            `Sweep refused: ${result.error}`,
        });
        break;
      }

      case 'relay': {
        const on = interaction.options.getString('state', true) === 'on';
        state.setApplicationOn(on);
        await interaction.reply({
          content: `Relay is now **${on ? 'ON' : 'OFF'}**.`,
          flags: MessageFlags.Ephemeral,
        });
        break;
      }

      case 'clearqueue': {
        const cleared = messages.clearQueue();
        await interaction.reply({
          content: `Queue cleared (${cleared} dropped).`,
          flags: MessageFlags.Ephemeral,
        });
        break;
      }

      case 'settings': {
        await interaction.reply({
          embeds: [this.settingsEmbed()],
          components: this.settingsComponents(),
          flags: MessageFlags.Ephemeral,
        });
        break;
      }

      case 'templates': {
        await interaction.reply({
          embeds: [this.templatesEmbed()],
          flags: MessageFlags.Ephemeral,
        });
        break;
      }

      case 'editor': {
        const selected = interaction.options.getString('template') ??
          (state.config.multiTemplateEnabled ? state.config.templates[0]?.id : undefined);
        await interaction.showModal(this.editorModal(selected ?? undefined));
        break;
      }

      case 'test': {
        const nationId = interaction.options.getInteger('nation_id', true);
        const confirmed = interaction.options.getBoolean('confirm', true);

        if (!confirmed) {
          await interaction.reply({
            content: `This sends a **real** message to #${nationId} and starts its 60-hour cooldown. ` +
              'Re-run with `confirm:true` if that is what you want.',
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        await interaction.deferReply({flags: MessageFlags.Ephemeral});

        const result = await messages.sendTest({
          nation_id: nationId,
          nation: interaction.options.getString('nation_name') ?? `Nation ${nationId}`,
          leader: interaction.options.getString('leader_name') ?? 'Operative',
        }, interaction.options.getString('template') ?? undefined);

        await interaction.editReply({
          content: result.ok ?
            `Test delivered to #${nationId}. The cooldown is now recorded.` :
            `Test failed: ${result.error}`,
        });
        break;
      }

      default:
        await interaction.reply({content: 'Unknown command.', flags: MessageFlags.Ephemeral});
    }
  }

  private async handleButton(interaction: ButtonInteraction): Promise<void> {
    if (!(await this.requireAdmin(interaction))) return;

    switch (interaction.customId) {
      case 'lz:relay': {
        state.setApplicationOn(!state.isApplicationOn);
        break;
      }

      case 'lz:analytics': {
        state.writeConfig({
          ...state.config,
          analyticsEnabled: !state.config.analyticsEnabled,
        });
        break;
      }

      case 'lz:pings': {
        state.writeConfig({
          ...state.config,
          discordPingsEnabled: !state.config.discordPingsEnabled,
        });
        break;
      }

      case 'lz:editor': {
        await interaction.showModal(this.editorModal());
        return;
      }

      case 'lz:multi': {
        state.writeConfig({
          ...state.config,
          multiTemplateEnabled: !state.config.multiTemplateEnabled,
        });
        break;
      }

      case 'lz:mode': {
        state.writeConfig({
          ...state.config,
          templateMode: state.config.templateMode === 'even' ? 'weighted' : 'even',
        });
        break;
      }

      case 'lz:refresh':
        break;

      default: {
        if (interaction.customId.startsWith('lz:edit:')) {
          const templateId = interaction.customId.slice('lz:edit:'.length);
          await interaction.showModal(this.editorModal(templateId));
          return;
        }
        break;
      }
    }

    await interaction.update({
      embeds: [this.settingsEmbed()],
      components: this.settingsComponents(),
    });
  }

  private editorModal(templateId?: string): ModalBuilder {
    const template = templateId ?
      state.config.templates.find((candidate) => candidate.id === templateId) :
      undefined;
    const subject = template?.subject ?? state.config.messageSubject;
    const html = template?.html ?? state.config.messageHTML;
    const part1 = html.slice(0, 4000);
    const part2 = html.slice(4000, 8000);

    const subjectInput = new TextInputBuilder()
        .setCustomId('subject')
        .setLabel('Subject')
        .setStyle(TextInputStyle.Short)
        .setMaxLength(300)
        .setRequired(true)
        .setValue(subject.slice(0, 300));

    const part1Input = new TextInputBuilder()
        .setCustomId('html1')
        .setLabel('Message HTML — part 1')
        .setStyle(TextInputStyle.Paragraph)
        .setMaxLength(4000)
        .setRequired(true)
        .setValue(part1);

    const part2Input = new TextInputBuilder()
        .setCustomId('html2')
        .setLabel('Message HTML — part 2 (optional)')
        .setStyle(TextInputStyle.Paragraph)
        .setMaxLength(4000)
        .setRequired(false);

    if (part2) part2Input.setValue(part2);

    return new ModalBuilder()
        .setCustomId(`lz:editor-submit:${template?.id ?? 'single'}`)
        .setTitle(`Edit ${template?.name ?? 'message'}`.slice(0, 45))
        .addComponents(
            new ActionRowBuilder<TextInputBuilder>().addComponents(subjectInput),
            new ActionRowBuilder<TextInputBuilder>().addComponents(part1Input),
            new ActionRowBuilder<TextInputBuilder>().addComponents(part2Input),
        );
  }

  private async handleEditorSubmit(interaction: ModalSubmitInteraction): Promise<void> {
    if (!(await this.requireAdmin(interaction))) return;

    const templateId = interaction.customId.split(':')[2] ?? 'single';
    const subject = interaction.fields.getTextInputValue('subject');
    const html1 = interaction.fields.getTextInputValue('html1');
    const html2 = interaction.fields.getTextInputValue('html2');
    const html = `${html1}${html2}`;

    if (!subject.trim() || !html.trim()) {
      await interaction.reply({
        content: 'Subject and HTML cannot be empty.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    let savedAs = 'message';

    if (templateId !== 'single' && state.config.multiTemplateEnabled) {
      const template = state.config.templates.find((candidate) => candidate.id === templateId);

      if (!template) {
        await interaction.reply({
          content: `Template ${templateId} was not found.`,
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const templates = state.config.templates.map((candidate) =>
        candidate.id === templateId ? {...candidate, subject, html} : candidate);

      state.writeConfig({...state.config, templates});
      savedAs = template.name;
    } else {
      state.writeConfig({...state.config, messageSubject: subject, messageHTML: html});
    }

    const locks = lockSummary(html, subject);
    const readiness = state.config.multiTemplateEnabled ?
      ` ${state.templatesStatus()}` :
      '';

    await interaction.reply({
      content: locks.count > 0 ?
        `Saved ${savedAs}. ${locks.count} lock(s) remain, so sending stays disabled.${readiness}` :
        `Saved ${savedAs}. The template is unlocked.${readiness}`,
      flags: MessageFlags.Ephemeral,
    });
  }

  private templatesEmbed(): EmbedBuilder {
    const readiness = templateReadiness(state.config.templates);
    const description = readiness.map((entry, index) => {
      const template = state.config.templates[index];
      const status = entry.ready ? 'ready' : `blocked: ${entry.issues.join(', ')}`;

      return `**${entry.name}** (${entry.id})\n` +
        `Weight ${template.weight} · ${status}\n` +
        `Subject: \`${truncate(template.subject, 80)}\``;
    }).join('\n\n');

    return new EmbedBuilder()
        .setColor(readiness.every((entry) => entry.ready) ? GOOD : ORANGE)
        .setTitle(`Template slots — ${state.config.multiTemplateEnabled ?
          `multi on (${state.config.templateMode})` :
          'multi off'}`)
        .setDescription(description)
        .setFooter({text: 'Lazarus · use /settings to toggle multi-template'})
        .setTimestamp();
  }

  private helpEmbed(): EmbedBuilder {
    return new EmbedBuilder()
        .setColor(ORANGE)
        .setTitle('Lazarus commands')
        .setDescription([
          '**Relay**',
          '`/status` — relay, queue, locks, 24h totals',
          '`/analytics` — sends, opens, clicks, campaigns, quota',
          '`/queue` — current send queue',
          '`/sweep` — run a sweep now',
          '`/relay state:<on|off>` — switch the relay',
          '`/clearqueue` — drop queued nations',
          '`/pings state:<on|off>` — opt in or out of recruitment pings',
          '',
          '**Template**',
          '`/settings` — admin panel with buttons',
          '`/templates` — three slots, weights, readiness',
          '`/editor template:<rm1|rm2|rm3>` — edit a slot in a modal',
          '`/test nation_id:<id> confirm:true template:<rm1|rm2|rm3>` — real test send',
          '',
          '`/help` — this list',
          '',
          `Notifications: **${this.settings?.notify ?? 'off'}** · ` +
          `batch window ${this.settings ? duration(this.settings.batchWindowMs) : '—'}`,
        ].join('\n'))
        .setFooter({text: 'Admin only except /status and /help · Lazarus'})
        .setTimestamp();
  }
}

export const discordBot = new LazarusDiscordBot();
export default discordBot;
