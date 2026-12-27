import path from 'node:path';
import { SYSTEM_PROMPT } from '@xora/engine';
import {
    bilingual,
    type HostMethods,
    type HostNotifications,
    methods,
    notifications,
    PROTOCOL_VERSION,
    type PromptLayer,
    RpcError,
    RpcErrorCode,
    RpcPeer,
    type RpcTransport,
    resolveLanguage,
    type Settings,
    type ThreadMeta,
} from '@xora/protocol';
import { completeModel } from '@xora/providers';
import { XoraDatabase } from '@xora/storage';
import { ApprovalService } from './approvals.ts';
import { Bus } from './bus.ts';
import { ChiefService, registerChiefHandlers } from './chief.ts';
import { ConnectionService } from './connections.ts';
import { DistillService } from './distill.ts';
import { EngineManager } from './engines/manager.ts';
import { EXTERNAL_ENGINES, engineById, XORA_ENGINE } from './engines/registry.ts';
import { ExtensionService } from './extensions.ts';
import {
    applyInlineEdit,
    findFiles,
    INLINE_EDIT_SYSTEM,
    inlineEditPrompt,
    listForPreview,
    readForPreview,
    unfence,
} from './files.ts';
import { GoalService } from './goals.ts';
import { HistoryService } from './history.ts';
import { detectLocalServers } from './local-models.ts';
import { HostLog, type Logger } from './log.ts';
import { MemberService, parseRoutineKey, registerMemberHandlers } from './members.ts';
import { MemoryExtractor } from './memory/extractor.ts';
import { MemoryService } from './memory/service.ts';
import { offPeakStartFor } from './off-peak.ts';
import { type HostPaths, hostPaths } from './paths.ts';
import { DEFAULT_WORKSPACE_ID, ProjectService } from './projects.ts';
import { PromptService } from './prompts.ts';
import { ReviewService } from './review.ts';
import { ApprovalReviewer } from './reviewer.ts';
import { ScoreService } from './scores.ts';
import { SettingsService } from './settings.ts';
import { combineShared } from './shared-tools.ts';
import type { ShellApi } from './shell.ts';
import { mergePath, resolveLoginPath } from './shell-env.ts';
import { SubagentService } from './subagents.ts';
import { registerTeamHandlers, TeamService } from './team.ts';
import { TerminalService } from './terminals.ts';
import { setLanguageSource, textOf } from './text.ts';
import { ThreadStore } from './threads.ts';
import { TitleService } from './titles.ts';
import { type TriggerFire, TriggerService } from './triggers.ts';
import { defaultThreadTitle, type SharedTools, TurnService } from './turns.ts';
import { UpdateService } from './updates.ts';
import { UsageService } from './usage.ts';
import { which } from './which.ts';
import { registerWorkflowHandlers, triggerKey, WorkflowService } from './workflows.ts';
import { WorktreeService } from './worktrees.ts';

const TEXT = bilingual(
    {
        interrupted: '应用在这一轮运行时退出了，这一轮没有完成',
        systemLayer: '系统（xora统一）',
        builtIn: '内置',
        memory: '记忆',
        team: '团队',
        subagent: '子agent',
        member: '成员',
        extensions: '扩展',
        projectBusy: '这个项目里还有线程在运行',
        unknownEngine: (id: string) => `未知的引擎：${id}`,
        stopToMove: '线程正在运行，先停止再迁移',
        inWorktree: '线程已经在worktree里',
        inProjectFolder: '线程已经在主目录',
        modelUnavailable: (model: string) => `模型不可用：${model}`,
        candidate: (number: number, model: string) => `候选${number}·${model}`,
        stopToApply: '线程正在运行，先停止再应用',
        notInWorktree: '这个线程不在worktree里',
        stopToRemoveWorktree: '线程正在运行，先停止再删除worktree',
        modelNotConnected: '这个模型不在已连接的模型里',
        stopToDelete: '线程正在运行，先停止再删除',
        noModel: '还没有选择模型',
        textOnly: '只能编辑文本文件',
        noCheckpoint: '这一轮没有检查点',
        stopToRevert: '线程正在运行，先停止再撤销',
        noCheckpointToRevert: '这一轮没有检查点，无法撤销',
    },
    {
        interrupted: 'The app quit while this turn was running, so the turn did not finish',
        systemLayer: 'System (unified by Xora)',
        builtIn: 'Built-in',
        memory: 'Memory',
        team: 'Team',
        subagent: 'Subagent',
        member: 'Member',
        extensions: 'Extensions',
        projectBusy: 'Threads in this project are still running',
        unknownEngine: (id) => `Unknown engine: ${id}`,
        stopToMove: 'The thread is running; stop it before moving it',
        inWorktree: 'The thread is already in a worktree',
        inProjectFolder: 'The thread is already in the project folder',
        modelUnavailable: (model) => `Model not available: ${model}`,
        candidate: (number, model) => `Candidate ${number} · ${model}`,
        stopToApply: 'The thread is running; stop it before applying its changes',
        notInWorktree: 'This thread is not in a worktree',
        stopToRemoveWorktree: 'The thread is running; stop it before deleting its worktree',
        modelNotConnected: 'This model is not one of the connected models',
        stopToDelete: 'The thread is running; stop it before deleting it',
        noModel: 'No model selected yet',
        textOnly: 'Only text files can be edited',
        noCheckpoint: 'This turn has no checkpoint',
        stopToRevert: 'The thread is running; stop it before undoing the turn',
        noCheckpointToRevert: 'This turn has no checkpoint, so it cannot be undone',
    },
);

export interface HostOptions {
    readonly dataDir: string;
    readonly shell: ShellApi;
    readonly bundleVersion: string;
    readonly shellVersion: string;
    readonly log?: Logger;
    /** Path of the xora engine entry when it runs over stdio (tests); defaults to `<bundle>/engine/index.cjs`. */
    readonly engineEntry?: string;
    /** Skip resolving the login shell PATH (tests). */
    readonly skipShellEnv?: boolean;
    readonly fetch?: typeof fetch;
    /** Titles written by a model (06 §28); `false` keeps the start of the request (scripted tests). */
    readonly modelTitles?: boolean;
    /** Post-turn memory candidate extraction by a model; defaults to `modelTitles !== false`. */
    readonly modelMemory?: boolean;
    /** Home directory for user skills and MCP config imports; tests point it at a temporary folder. */
    readonly home?: string;
}

export type UiPeer = RpcPeer<HostMethods, HostNotifications>;

/**
 * The host: the single owner of state and the only place decisions are made (02 §1). It serves any number of
 * UI windows over the protocol and drives engines over ACP.
 */
export class HostCore {
    readonly paths: HostPaths;
    readonly log: Logger;
    readonly db: XoraDatabase;
    readonly bus = new Bus();
    readonly settings: SettingsService;
    readonly projects: ProjectService;
    readonly threads: ThreadStore;
    readonly connections: ConnectionService;
    readonly prompts: PromptService;
    readonly scores: ScoreService;
    readonly approvals: ApprovalService;
    readonly review: ReviewService;
    readonly usage: UsageService;
    readonly engines: EngineManager;
    readonly turns: TurnService;
    readonly subagents: SubagentService;
    /** Long-term memory of members, organizations and the user (20 §4.6). */
    readonly memory: MemoryService;
    readonly updates: UpdateService;
    readonly terminals: TerminalService;
    readonly worktrees: WorktreeService;
    readonly goals: GoalService;
    readonly extensions: ExtensionService;
    readonly team: TeamService;
    readonly workflows: WorkflowService;
    readonly distill: DistillService;
    readonly members: MemberService;
    /** The chief assistant (06 §23): the one place the user talks to. */
    readonly chief: ChiefService;
    /** The supervisor that answers approval cards on the user's behalf (06 §24). */
    readonly reviewer: ApprovalReviewer;
    /** Titles from the gist of a conversation's opening request (06 §28). */
    readonly titles: TitleService | undefined;
    /** Distills reusable project notes when a turn recovers from a tool failure. */
    readonly memoryExtractor: MemoryExtractor | undefined;
    readonly triggers: TriggerService;
    #triggerSync: ReturnType<typeof setInterval> | undefined;
    readonly #options: HostOptions;
    readonly #startedAt = Date.now();
    /** The tools every thread of the Xora engine may get beside its run's: the `agent` tool and memory. */
    #shared: SharedTools | undefined;

    private constructor(options: HostOptions, bundleDir: string, systemLanguages: readonly string[]) {
        this.#options = options;
        this.paths = hostPaths(options.dataDir);
        this.log = options.log ?? new HostLog(this.paths.logsDir);
        this.db = new XoraDatabase(this.paths.database);
        this.db.migrate();
        const userAgent = `XoraCode/${options.bundleVersion}`;
        this.settings = new SettingsService(this.db);
        // Before the services below: some write notes as soon as they recover, e.g. a run paused by the restart.
        setLanguageSource(() => resolveLanguage(this.settings.get().language, systemLanguages));
        this.projects = new ProjectService(this.db, this.bus, path.join(this.paths.root, 'workspace'));
        this.threads = new ThreadStore(this.db, this.bus, this.paths.threadsDir);
        this.connections = new ConnectionService(this.db, options.shell, this.bus, this.log, userAgent);
        this.prompts = new PromptService(
            this.paths.promptsDir,
            this.paths.projectsDir,
            () => this.settings.get().globalPrompt,
        );
        this.approvals = new ApprovalService(this.db, this.bus);
        this.review = new ReviewService(this.paths.checkpointsDir, this.log);
        this.usage = new UsageService(this.db, () => this.settings.get());
        this.scores = new ScoreService(this.db);
        this.worktrees = new WorktreeService({ rootDir: this.paths.worktreesDir, log: this.log, review: this.review });
        this.extensions = new ExtensionService({
            dir: this.paths.extensionsDir,
            projects: this.projects,
            shell: options.shell,
            bus: this.bus,
            log: this.log,
            ...(options.home ? { home: options.home } : {}),
        });
        const engineData = path.join(this.paths.enginesDir, 'xora');
        this.engines = new EngineManager({
            log: this.log,
            version: options.bundleVersion,
            shell: options.shell,
            launch: async (definition) => {
                if (definition.kind === 'builtin') {
                    const env = {
                        ...process.env,
                        NODE_NO_WARNINGS: '1',
                        XORA_ENGINE_DATA: engineData,
                        XORA_ENGINE_VERSION: options.bundleVersion,
                    };
                    // In the app the bootstrap forks it from the bundle as a utility process, so the Electron binary
                    // never runs as plain Node (10 §6); tests and runs outside Electron use this process's Node.
                    if (options.shell.startEngine) {
                        return { kind: 'utility', entry: 'engine/index.cjs', env };
                    }
                    const entry = options.engineEntry ?? path.join(bundleDir, 'engine', 'index.cjs');
                    return { kind: 'stdio', command: process.execPath, args: [entry], env };
                }
                if (!definition.command) {
                    throw new Error(`engine ${definition.id} has no launch command`);
                }
                return {
                    kind: 'stdio',
                    command: definition.command,
                    args: definition.args ?? [],
                    env: { ...process.env, ...definition.env, GROK_TELEMETRY_ENABLED: '0' },
                };
            },
        });
        this.titles =
            options.modelTitles === false
                ? undefined
                : new TitleService({
                      threads: this.threads,
                      connections: this.connections,
                      settings: this.settings,
                      usage: this.usage,
                      bus: this.bus,
                      log: this.log,
                      userAgent,
                  });
        this.memory = new MemoryService({
            membersDir: this.paths.membersDir,
            orgsDir: this.paths.orgsDir,
            projects: this.projects,
            log: this.log,
            db: this.db,
            memberNames: async (projectId) =>
                new Map((await this.members.list(projectId).catch(() => [])).map((member) => [member.id, member.name])),
            conversations: (query) => this.threads.excerpts(query),
            thread: (threadId) => this.threads.find(threadId),
            onChanged: (memberId) => this.bus.broadcast('member.changed', { memberId }),
        });
        this.memoryExtractor =
            (options.modelMemory ?? options.modelTitles !== false)
                ? new MemoryExtractor({
                      threads: this.threads,
                      memory: this.memory,
                      connections: this.connections,
                      settings: this.settings,
                      usage: this.usage,
                      bus: this.bus,
                      log: this.log,
                      userAgent,
                  })
                : undefined;
        this.turns = new TurnService({
            threads: this.threads,
            ...(this.titles ? { titles: this.titles } : {}),
            projects: this.projects,
            connections: this.connections,
            settings: this.settings,
            prompts: this.prompts,
            approvals: this.approvals,
            review: this.review,
            usage: this.usage,
            engines: this.engines,
            bus: this.bus,
            shell: options.shell,
            log: this.log,
            userAgent,
            portFor: (threadId) => this.worktrees.port(threadId),
            extensions: this.extensions,
            sharedTools: () => this.#shared,
            memory: this.memory,
            onTurnEnded: (event) => {
                this.subagents.onTurnEnded(event);
                void this.goals.onTurnEnded(event).catch((error) => this.log.warn(`goal: ${String(error)}`));
                this.team.onTurnEnded(event);
                this.workflows.onTurnEnded(event);
                this.chief.onTurnEnded(event);
                this.memoryExtractor?.onTurnEnded(event);
            },
        });
        this.members = new MemberService({
            threads: this.threads,
            ...(this.titles ? { titles: this.titles } : {}),
            turns: this.turns,
            projects: this.projects,
            connections: this.connections,
            settings: this.settings,
            bus: this.bus,
            log: this.log,
            orgsDir: this.paths.orgsDir,
            membersDir: this.paths.membersDir,
            memory: this.memory,
            usage: this.usage,
            scores: this.scores,
            skillLibraryDir: this.paths.skillLibraryDir,
            approvals: this.approvals,
            // The organization assistant's GitHub search goes through the host's fetch (tests give a fake one).
            ...(options.fetch ? { hub: { fetch: options.fetch } } : {}),
            onRoutinesChanged: () => this.#syncTriggers(),
        });
        this.subagents = new SubagentService({
            threads: this.threads,
            projects: this.projects,
            turns: this.turns,
            connections: this.connections,
            settings: this.settings,
            log: this.log,
            orgsDir: this.paths.orgsDir,
            members: this.members,
        });
        this.#shared = combineShared([this.subagents, this.memory]);
        this.goals = new GoalService({
            threads: this.threads,
            projects: this.projects,
            turns: () => this.turns,
            log: this.log,
        });
        this.team = new TeamService({
            ...(this.titles ? { titles: this.titles } : {}),
            db: this.db,
            bus: this.bus,
            log: this.log,
            threads: this.threads,
            projects: this.projects,
            connections: this.connections,
            settings: this.settings,
            approvals: this.approvals,
            usage: this.usage,
            worktrees: this.worktrees,
            turns: this.turns,
            orgsDir: this.paths.orgsDir,
            members: this.members,
            scores: this.scores,
            userAgent,
        });
        // The webhook keeps its port across restarts, so the URL given out stays valid (06 §12).
        const webhookPort = Number(this.#value('webhookPort') ?? 0);
        this.triggers = new TriggerService({
            log: this.log,
            ...(Number.isInteger(webhookPort) && webhookPort > 0 ? { webhookPort } : {}),
        });
        this.workflows = new WorkflowService({
            db: this.db,
            bus: this.bus,
            log: this.log,
            threads: this.threads,
            projects: this.projects,
            connections: this.connections,
            settings: this.settings,
            approvals: this.approvals,
            usage: this.usage,
            turns: this.turns,
            team: this.team,
            orgsDir: this.paths.orgsDir,
            workflowsDir: this.paths.workflowsDir,
            offPeakAt: (models, now) => offPeakStartFor(this.connections, models, new Date(now))?.getTime(),
            onTriggersChanged: () => this.#syncTriggers(),
            webhookUrl: (key) => this.triggers.webhookUrl(key),
            nextScheduledAt: (key) => this.triggers.nextScheduledAt(key),
            muteFiles: (projectDir) => {
                const files = this.triggers.muteFiles(projectDir);
                const git = this.triggers.muteGit(projectDir);
                return () => {
                    files();
                    git();
                };
            },
            userAgent,
            members: this.members,
        });
        this.triggers.onFire((fire) => this.#onTrigger(fire));
        this.chief = new ChiefService({
            ...(this.titles ? { titles: this.titles } : {}),
            threads: this.threads,
            turns: this.turns,
            projects: this.projects,
            connections: this.connections,
            settings: this.settings,
            approvals: this.approvals,
            bus: this.bus,
            log: this.log,
            orgsDir: this.paths.orgsDir,
            team: this.team,
            workflows: this.workflows,
            members: this.members,
            extensions: this.extensions,
        });
        this.reviewer = new ApprovalReviewer({
            approvals: this.approvals,
            threads: this.threads,
            projects: this.projects,
            connections: this.connections,
            settings: this.settings,
            usage: this.usage,
            bus: this.bus,
            log: this.log,
            orgsDir: this.paths.orgsDir,
            team: this.team,
            supervisorOf: (memberId) => this.members.supervisorOf(memberId),
            userAgent,
        });
        this.distill = new DistillService({
            ...(this.titles ? { titles: this.titles } : {}),
            threads: this.threads,
            turns: this.turns,
            projects: this.projects,
            settings: this.settings,
            log: this.log,
            workflowsDir: this.paths.workflowsDir,
            extensionsDir: this.paths.extensionsDir,
        });
        this.updates = new UpdateService({
            settings: this.settings,
            shell: options.shell,
            bus: this.bus,
            log: this.log,
            downloadsDir: this.paths.downloadsDir,
            bundleDir,
            bundleVersion: options.bundleVersion,
            shellVersion: options.shellVersion,
            ...(options.fetch ? { fetch: options.fetch } : {}),
        });
        this.terminals = new TerminalService({
            bus: this.bus,
            log: this.log,
            modulesDir: async () => (await options.shell.info()).shellModulesDir,
        });
    }

    static async create(options: HostOptions): Promise<HostCore> {
        const info = await options.shell.info();
        // An older shell does not report the system's languages; its UI showed Chinese.
        const core = new HostCore(options, info.bundleDir, info.languages ?? ['zh-CN']);
        core.#recover();
        if (!options.skipShellEnv) {
            const login = await resolveLoginPath();
            const merged = mergePath(process.env.PATH, login);
            if (merged) {
                process.env.PATH = merged;
            }
        }
        core.#tellShellLanguage();
        await core.distill.restore().catch((error) => core.log.warn(`distill: ${String(error)}`));
        await core.members.restore().catch((error) => core.log.warn(`members: ${String(error)}`));
        await core.chief.restore().catch((error) => core.log.warn(`chief: ${String(error)}`));
        core.#syncTriggers();
        // Also catches what no event reports: a project that lost its trust, a workflow file edited by hand.
        core.#triggerSync = setInterval(() => core.#syncTriggers(), 60_000);
        core.#triggerSync.unref?.();
        core.log.info(`host ${options.bundleVersion} ready, data in ${options.dataDir}`);
        return core;
    }

    #value(key: string): string | undefined {
        return this.db.get<{ value: string }>('select value from host_values where key = ?', [key])?.value;
    }

    #setValue(key: string, value: string): void {
        this.db.run(
            'insert into host_values (key, value) values (?, ?) on conflict (key) do update set value = excluded.value',
            [key, value],
        );
    }

    #syncing: Promise<void> = Promise.resolve();

    /** Hands the switched-on workflow triggers and the members' routines to the trigger service (06 §12, §18). */
    #syncTriggers(): void {
        this.#syncing = this.#syncing
            .then(async () => {
                const [enabled, routines] = await Promise.all([
                    this.workflows.enabledTriggers(),
                    this.members.triggerTargets(),
                ]);
                await this.triggers.update([
                    ...enabled.map((entry) => ({
                        key: triggerKey(entry.projectId, entry.key),
                        projectDir: entry.projectDir,
                        spec: entry.definition.trigger,
                        ...(entry.lastScheduledAt !== undefined ? { lastScheduledAt: entry.lastScheduledAt } : {}),
                        ...(entry.webhookToken ? { webhookToken: entry.webhookToken } : {}),
                    })),
                    ...routines,
                ]);
                const port = this.triggers.webhookPort();
                if (port !== undefined && String(port) !== this.#value('webhookPort')) {
                    this.#setValue('webhookPort', String(port));
                }
            })
            .catch((error) =>
                this.log.warn(`workflow triggers: ${error instanceof Error ? error.message : String(error)}`),
            );
    }

    #onTrigger(fire: TriggerFire): void {
        if (parseRoutineKey(fire.key)) {
            void this.members
                .fire(fire.key, fire.scheduledFor)
                .catch((error) =>
                    this.log.warn(`${fire.key}: ${error instanceof Error ? error.message : String(error)}`),
                );
            return;
        }
        const split = fire.key.indexOf('|');
        if (split < 0) return;
        const projectId = fire.key.slice(0, split);
        const key = fire.key.slice(split + 1);
        void this.workflows
            .fire({
                projectId,
                key,
                trigger: {
                    reason: fire.reason,
                    ...(fire.files ? { files: fire.files } : {}),
                    ...(fire.git ? { branch: fire.git.branch, commit: fire.git.commit, event: fire.git.event } : {}),
                    ...(fire.payload !== undefined ? { payload: fire.payload } : {}),
                },
                ...(fire.scheduledFor !== undefined ? { scheduledFor: fire.scheduledFor } : {}),
            })
            .catch((error) =>
                this.log.warn(
                    `workflow ${key}: trigger failed: ${error instanceof Error ? error.message : String(error)}`,
                ),
            );
    }

    /** Threads a crash left running are marked failed, with a closing event so the timeline is complete. */
    #recover(): void {
        const rows = this.db.all<{ thread_id: string; turn_id: string; started_at: number }>(
            `select thread_id, turn_id, started_at from turns where status = 'running'`,
        );
        for (const row of rows) {
            if (!this.threads.find(row.thread_id)) {
                continue;
            }
            const now = Date.now();
            this.threads.append(
                row.thread_id,
                'turn.failed',
                {
                    turnId: row.turn_id,
                    durationMs: now - row.started_at,
                    error: {
                        id: `recovered-${row.turn_id}`,
                        turnId: row.turn_id,
                        ts: now,
                        type: 'error',
                        errorClass: 'engine',
                        message: textOf(TEXT).interrupted,
                        retryable: true,
                    },
                },
                { turnId: row.turn_id },
            );
            this.threads.endTurn(row.thread_id, row.turn_id, 'interrupted', undefined);
        }
        const marked = this.threads.recoverInterrupted();
        if (marked.length > 0) {
            this.log.warn(`marked ${marked.length} interrupted thread(s) as failed`);
        }
    }

    startBackgroundWork(): void {
        this.updates.startAutoCheck();
    }

    async #effectiveLayers(thread: ThreadMeta): Promise<PromptLayer[]> {
        const project = this.db.get<{ path: string }>('select path from projects where id = ?', [thread.projectId]);
        const projectRoot = project?.path ?? '';
        const cwd = thread.location.kind === 'worktree' ? thread.location.path : projectRoot;
        const layers = this.prompts.layers({
            projectId: thread.projectId,
            projectRoot,
            cwd,
            sessionPrompt: this.threads.sessionPrompt(thread.id),
        });
        const text = textOf(TEXT);
        const system: PromptLayer = {
            id: 'system',
            title: text.systemLayer,
            source: text.builtIn,
            text: SYSTEM_PROMPT,
            chars: SYSTEM_PROMPT.length,
            tokens: Math.ceil(SYSTEM_PROMPT.length / 4),
            truncated: false,
            editable: false,
        };
        const extra = (layer: { id: string; title: string; text: string }, source: string): PromptLayer => ({
            id: layer.id,
            title: layer.title,
            source,
            text: layer.text,
            chars: layer.text.length,
            tokens: Math.ceil(layer.text.length / 4),
            truncated: false,
            editable: false,
        });
        // The same order the engine gets (see TurnService): team layers after the user's global layer, skills last.
        const team = (await this.turns.hostLayers(thread)).map((layer) =>
            extra(
                layer,
                layer.id === 'memory'
                    ? text.memory
                    : thread.parent
                      ? text.subagent
                      : thread.agentId && !thread.teamRunId && !thread.workflowRunId
                        ? text.member
                        : text.team,
            ),
        );
        const globalIndex = layers.findIndex((layer) => layer.id === 'user_global_instructions');
        let skills: PromptLayer[] = [];
        try {
            const project = await this.projects.get(thread.projectId);
            skills = (await this.extensions.promptLayers(project)).map((layer) => extra(layer, text.extensions));
        } catch (error) {
            this.log.warn(`effective prompt: ${error instanceof Error ? error.message : String(error)}`);
        }
        return [system, ...layers.slice(0, globalIndex + 1), ...team, ...layers.slice(globalIndex + 1), ...skills];
    }

    /** Serves one UI window. The returned peer is disposed when the window's port closes. */
    connectUi(transport: RpcTransport): UiPeer {
        const peer: UiPeer = new RpcPeer(transport, {
            methods,
            notifications,
            onProtocolError: (error) => this.log.warn(`ui protocol error: ${error.message}`),
        });
        const subscriber = {
            notify: (method: keyof HostNotifications & string, params: unknown) => peer.notify(method, params as never),
        };
        const remove = this.bus.add(subscriber);
        peer.onDispose(remove);
        const { settings, projects, threads, turns, approvals, connections, prompts, usage, review, updates, shell } = {
            settings: this.settings,
            projects: this.projects,
            threads: this.threads,
            turns: this.turns,
            approvals: this.approvals,
            connections: this.connections,
            prompts: this.prompts,
            usage: this.usage,
            review: this.review,
            updates: this.updates,
            shell: this.#options.shell,
        };
        const ok = { ok: true as const };

        peer.handle('system.ping', ({ sentAt }) => ({ sentAt, receivedAt: Date.now() }));
        peer.handle('system.info', async () => {
            const info = await shell.info();
            return {
                protocolVersion: PROTOCOL_VERSION,
                bundleVersion: this.#options.bundleVersion,
                shellVersion: this.#options.shellVersion,
                hostPid: process.pid,
                platform: process.platform,
                arch: process.arch,
                versions: { node: process.versions.node, electron: process.versions.electron ?? 'none' },
                dataDir: info.dataDir,
                uptimeMs: Date.now() - this.#startedAt,
            };
        });
        peer.handle('system.open', async ({ kind, target }) => {
            if (kind === 'external' && !/^https?:\/\//.test(target)) {
                throw new RpcError(RpcErrorCode.InvalidParams, 'only http(s) links can be opened externally');
            }
            await shell.open(kind, target);
            return ok;
        });

        peer.handle('project.list', () => projects.list());
        peer.handle('project.add', ({ path: dir }) => projects.add(dir));
        peer.handle('project.pick', async () => {
            const picked = await shell.pickDirectory();
            return picked ? projects.add(picked) : null;
        });
        peer.handle('project.update', ({ projectId, ...patch }) => projects.update(projectId, patch));
        peer.handle('project.remove', async ({ projectId }) => {
            const project = await projects.get(projectId);
            if (project.id === DEFAULT_WORKSPACE_ID) {
                throw new RpcError(RpcErrorCode.Rejected, `project not found: ${projectId}`);
            }
            const projectThreads = threads.list({ projectId, includeArchived: true });
            const teamRuns = await this.team.list(projectId);
            const workflowRuns = await this.workflows.runs(projectId);
            const teamBusy = teamRuns.some((run) => !['done', 'failed', 'cancelled'].includes(run.status));
            const workflowBusy = workflowRuns.some((run) => !['completed', 'failed', 'cancelled'].includes(run.status));
            if (projectThreads.some((thread) => turns.isRunning(thread.id)) || teamBusy || workflowBusy) {
                throw new RpcError(RpcErrorCode.Rejected, textOf(TEXT).projectBusy);
            }
            for (const run of workflowRuns) {
                if (!run.parentRunId) {
                    await this.workflows.deleteRun(run.id).catch(() => undefined);
                }
            }
            for (const run of teamRuns) {
                await this.team.delete(run.id).catch(() => undefined);
            }
            const fallback =
                (await projects.list()).find((item) => item.id !== projectId && !item.missing)?.id ??
                DEFAULT_WORKSPACE_ID;
            for (const thread of threads.list({ projectId, includeArchived: true })) {
                if (thread.role === 'chief') {
                    threads.update(thread.id, { projectId: fallback, location: { kind: 'local' } }, { touch: false });
                    continue;
                }
                if (thread.location.kind === 'worktree' && !project.missing) {
                    await this.worktrees.remove(project, thread.id, thread.location.path, true).catch(() => undefined);
                }
                approvals.clearSession(thread.id);
                void turns.endSession(thread, 'delete').catch(() => undefined);
                threads.delete(thread.id);
            }
            projects.remove(projectId);
            return ok;
        });

        peer.handle('thread.list', (params) => threads.list(params));
        const createThread = async (params: {
            projectId: string;
            title?: string;
            model?: { connectionId: string; model: string };
            mode?: 'ask' | 'auto_edit' | 'plan' | 'full';
            effort?: 'off' | 'low' | 'medium' | 'high' | 'max';
            sessionPrompt?: string;
            location?: 'local' | 'worktree';
            engine?: string;
            group?: string;
        }) => {
            const project = await projects.get(params.projectId);
            const current = settings.get();
            const engineId = params.engine ?? 'xora';
            if (!this.engine(engineId)) {
                throw new RpcError(RpcErrorCode.InvalidParams, textOf(TEXT).unknownEngine(engineId));
            }
            let thread = threads.create({
                projectId: project.id,
                title: params.title?.trim() || defaultThreadTitle(),
                engine: engineId,
                model: params.model ?? project.defaults?.model ?? current.defaultModel,
                mode: params.mode ?? project.defaults?.mode ?? current.defaultMode,
                effort: params.effort ?? current.defaultEffort,
                ...(params.sessionPrompt ? { sessionPrompt: params.sessionPrompt } : {}),
                ...(params.group ? { extra: { group: params.group } } : {}),
            });
            if (params.location === 'worktree') {
                try {
                    const created = await this.worktrees.create(project, thread.id);
                    thread = threads.update(thread.id, {
                        location: { kind: 'worktree', path: created.path, worktreeId: thread.id },
                    });
                    void this.worktrees.runSetup(project, created.path, created.port).catch(() => undefined);
                } catch (error) {
                    threads.delete(thread.id);
                    throw error;
                }
            }
            projects.touch(project.id);
            return thread;
        };
        peer.handle('thread.create', async (params) => {
            const thread = await createThread(params);
            // The mode picked for a new thread is where the next one starts, until the user picks another.
            if (params.mode) this.#remember({ defaultMode: params.mode });
            return thread;
        });
        peer.handle('thread.distill', ({ threadId, kind, scope }) =>
            this.distill.start({ threadId, kind, scope: scope ?? 'project' }),
        );
        peer.handle('memory.remember', ({ threadId, note, scope }) =>
            this.memory.rememberCandidate(threads.get(threadId), note, scope),
        );
        peer.handle('workflow.draft', ({ projectId, description, scope }) =>
            this.distill.draft({ projectId, description, scope: scope ?? 'project' }),
        );
        const history = new HistoryService({
            threads,
            projects,
            review,
            engines: this.engines,
            turns,
            log: this.log,
            createThread: (params) => createThread(params),
        });
        peer.handle('thread.rewind', ({ threadId, turnId, files, force }) =>
            history.rewind(threadId, turnId, files, force ?? false),
        );
        peer.handle('thread.fork', ({ threadId, afterTurnId }) => history.fork(threadId, afterTurnId));
        peer.handle('thread.handoff', async ({ threadId, to }) => {
            if (turns.isRunning(threadId)) {
                throw new RpcError(RpcErrorCode.Rejected, textOf(TEXT).stopToMove);
            }
            const thread = threads.get(threadId);
            const project = await projects.get(thread.projectId);
            if (to === 'worktree') {
                if (thread.location.kind === 'worktree') {
                    throw new RpcError(RpcErrorCode.Rejected, textOf(TEXT).inWorktree);
                }
                const created = await this.worktrees.create(project, thread.id);
                const result = await this.worktrees.handoff(project, project.path, created.path);
                const updated = threads.update(threadId, {
                    location: { kind: 'worktree', path: created.path, worktreeId: thread.id },
                });
                return { thread: updated, result };
            }
            if (thread.location.kind !== 'worktree') {
                throw new RpcError(RpcErrorCode.Rejected, textOf(TEXT).inProjectFolder);
            }
            const result = await this.worktrees.handoff(project, thread.location.path, project.path);
            if (result.status === 'failed') {
                return { thread, result };
            }
            const updated = threads.update(threadId, { location: { kind: 'local' } });
            return { thread: updated, result };
        });
        peer.handle('thread.bestOfN', async ({ projectId, text, models, mode }) => {
            const group = `g_${Date.now().toString(36)}`;
            const created: ThreadMeta[] = [];
            for (const [index, model] of models.entries()) {
                const summary = connections.model(model);
                if (!summary) {
                    throw new RpcError(RpcErrorCode.InvalidParams, textOf(TEXT).modelUnavailable(model.model));
                }
                const thread = await createThread({
                    projectId,
                    title: textOf(TEXT).candidate(index + 1, summary.name),
                    model,
                    location: 'worktree',
                    group,
                    ...(mode ? { mode } : {}),
                });
                created.push(thread);
            }
            // Picked in the same dialog as a new thread's mode.
            if (mode) this.#remember({ defaultMode: mode });
            for (const thread of created) {
                await turns.start(thread.id, text, []);
            }
            return { group, threads: created.map((thread) => threads.get(thread.id)) };
        });
        peer.handle('worktree.apply', async ({ threadId }) => {
            if (turns.isRunning(threadId)) {
                throw new RpcError(RpcErrorCode.Rejected, textOf(TEXT).stopToApply);
            }
            const thread = threads.get(threadId);
            if (thread.location.kind !== 'worktree') {
                throw new RpcError(RpcErrorCode.Rejected, textOf(TEXT).notInWorktree);
            }
            const project = await projects.get(thread.projectId);
            return this.worktrees.handoff(project, thread.location.path, project.path);
        });
        peer.handle('worktree.remove', async ({ threadId, force }) => {
            if (turns.isRunning(threadId)) {
                throw new RpcError(RpcErrorCode.Rejected, textOf(TEXT).stopToRemoveWorktree);
            }
            const thread = threads.get(threadId);
            if (thread.location.kind !== 'worktree') {
                throw new RpcError(RpcErrorCode.Rejected, textOf(TEXT).notInWorktree);
            }
            const project = await projects.get(thread.projectId);
            await this.worktrees.remove(project, threadId, thread.location.path, force ?? false);
            if (!thread.archived) {
                void turns.endSession(thread, 'archive');
            }
            threads.update(threadId, { archived: true });
            return ok;
        });
        const dirOf = async (threadId: string) => {
            const thread = threads.get(threadId);
            return turns.cwdOf(thread, await projects.get(thread.projectId));
        };
        peer.handle('git.diff', async ({ threadId, staged }) =>
            this.worktrees.diff(await dirOf(threadId), staged ?? false),
        );
        peer.handle('git.hunks', async ({ threadId, path: file, hunkIds, action, staged }) => {
            await this.worktrees.hunks(await dirOf(threadId), file, hunkIds, action, staged ?? false);
            return ok;
        });
        peer.handle('git.commit', async ({ threadId, message, all }) => ({
            commit: await this.worktrees.commit(await dirOf(threadId), message, all ?? false),
        }));
        peer.handle('thread.read', ({ threadId, afterSeq }) => {
            const thread = threads.get(threadId);
            return {
                thread,
                events: threads.events(threadId, afterSeq ?? 0),
                live: turns.live(threadId),
                lastSeq: thread.lastSeq,
            };
        });
        peer.handle('thread.subscribe', ({ threadId }) => {
            threads.get(threadId);
            this.bus.subscribe(subscriber, threadId);
            return ok;
        });
        peer.handle('thread.unsubscribe', ({ threadId }) => {
            this.bus.unsubscribe(subscriber, threadId);
            return ok;
        });
        peer.handle('thread.update', ({ threadId, title, model, mode, effort, pinned, archived }) => {
            const before = threads.get(threadId);
            if (model && !connections.model(model)) {
                throw new RpcError(RpcErrorCode.InvalidParams, textOf(TEXT).modelNotConnected);
            }
            const thread = threads.update(threadId, {
                ...(title !== undefined ? { title } : {}),
                ...(model !== undefined ? { model } : {}),
                ...(mode !== undefined ? { mode } : {}),
                ...(effort !== undefined ? { effort } : {}),
                ...(pinned !== undefined ? { pinned } : {}),
                ...(archived !== undefined ? { archived } : {}),
            });
            if (title !== undefined && title !== before.title) {
                threads.append(threadId, 'thread.renamed', { title });
            }
            if (archived === true && !before.archived && !turns.isRunning(threadId)) {
                void turns.endSession(thread, 'archive');
            }
            const config = {
                ...(model !== undefined && JSON.stringify(model) !== JSON.stringify(before.model) ? { model } : {}),
                ...(mode !== undefined && mode !== before.mode ? { mode } : {}),
                ...(effort !== undefined && effort !== before.effort ? { effort } : {}),
            };
            if (Object.keys(config).length > 0) {
                threads.append(threadId, 'thread.config', config);
            }
            if (mode !== undefined && mode !== before.mode) {
                // The switch reaches the tool calls already waiting for an answer, not only the next ones.
                approvals.reconsider(threadId, mode);
            }
            // The user's own threads only: team, workflow and subagent threads have modes of their own.
            if (mode !== undefined && !before.teamRunId && !before.workflowRunId && !before.parent) {
                this.#remember({ defaultMode: mode });
            }
            return thread;
        });
        peer.handle('thread.markRead', ({ threadId }) => {
            threads.update(threadId, { unread: false }, { touch: false });
            return ok;
        });
        peer.handle('thread.markReviewed', ({ threadId }) => {
            threads.update(threadId, { needsReview: false }, { touch: false });
            return ok;
        });
        peer.handle('thread.delete', ({ threadId }) => {
            if (turns.isRunning(threadId)) {
                throw new RpcError(RpcErrorCode.Rejected, textOf(TEXT).stopToDelete);
            }
            approvals.clearSession(threadId);
            void turns.endSession(threads.get(threadId), 'delete');
            threads.delete(threadId);
            return ok;
        });
        peer.handle('thread.search', ({ query }) => threads.search(query));

        peer.handle('turn.start', async ({ threadId, text, attachments }) => ({
            turnId: await turns.start(threadId, text, attachments ?? []),
        }));
        peer.handle('turn.queue', ({ threadId, text, attachments }) => turns.queue(threadId, text, attachments ?? []));
        peer.handle('turn.unqueue', ({ threadId, id }) => {
            turns.unqueue(threadId, id);
            return { ok: true as const };
        });
        peer.handle('turn.editQueued', ({ threadId, id, text }) => {
            turns.editQueued(threadId, id, text);
            return { ok: true as const };
        });
        peer.handle('turn.sendQueued', ({ threadId, id }) => turns.sendQueued(threadId, id));
        peer.handle('fs.read', async ({ threadId, path: file }) => readForPreview(await dirOf(threadId), file));
        peer.handle('fs.find', async ({ threadId, query }) => findFiles(await dirOf(threadId), query));
        peer.handle('fs.list', async ({ threadId, path: dir }) => listForPreview(await dirOf(threadId), dir ?? '.'));
        peer.handle('edit.inline', async ({ threadId, path: file, start, end, instruction }) => {
            const thread = threads.get(threadId);
            const ref = thread.model ?? settings.get().defaultModel;
            if (!ref) {
                throw new RpcError(RpcErrorCode.Rejected, textOf(TEXT).noModel);
            }
            const root = await dirOf(threadId);
            const preview = await readForPreview(root, file);
            if (preview.kind !== 'text' || preview.text === undefined) {
                throw new RpcError(RpcErrorCode.Rejected, textOf(TEXT).textOnly);
            }
            const content = preview.text;
            if (end > content.length || start > end) {
                throw new RpcError(RpcErrorCode.InvalidParams, 'selection is out of range');
            }
            const connection = await connections.providerConnection(ref.connectionId);
            const done = await completeModel(
                connection,
                {
                    model: ref.model,
                    system: [INLINE_EDIT_SYSTEM],
                    messages: [
                        {
                            role: 'user',
                            content: [
                                {
                                    type: 'text',
                                    text: inlineEditPrompt(preview.path, content, start, end, instruction),
                                },
                            ],
                        },
                    ],
                    effort: 'low',
                    maxOutputTokens: 16_000,
                },
                { userAgent: `XoraCode/${this.#options.bundleVersion}` },
            );
            if (done.usage) {
                const recorded = this.usage.record({
                    projectId: thread.projectId,
                    threadId,
                    turnId: 'inline-edit',
                    agentPath: 'inline-edit',
                    engine: 'xora',
                    provider: connection.preset.id,
                    model: ref.model,
                    usage: done.usage,
                    latencyMs: done.latencyMs,
                    status: 'ok',
                    source: 'vendor',
                });
                if (recorded.cost) {
                    this.bus.broadcast('usage.changed', { threadId, cost: recorded.cost });
                }
            }
            const replacement = unfence(
                done.message.content
                    .filter((part) => part.type === 'text')
                    .map((part) => (part.type === 'text' ? part.text : ''))
                    .join(''),
            );
            return {
                replacement,
                oldText: content,
                newText: content.slice(0, start) + replacement + content.slice(end),
            };
        });
        peer.handle('edit.apply', async ({ threadId, path: file, expectedOld, newText }) => {
            await applyInlineEdit(await dirOf(threadId), file, expectedOld, newText);
            return ok;
        });
        peer.handle('goal.start', ({ threadId, objective, acceptCommand, maxRounds, budget }) =>
            this.goals.start(threadId, {
                objective,
                ...(acceptCommand ? { acceptCommand } : {}),
                ...(maxRounds ? { maxRounds } : {}),
                ...(budget !== undefined ? { budget } : {}),
            }),
        );
        peer.handle('goal.stop', ({ threadId }) => this.goals.stop(threadId));
        // What the user starts a team or a workflow with is what the next one starts from.
        registerTeamHandlers(peer, this.team, (params, run) =>
            this.#remember({
                lastChoices: {
                    ...settings.get().lastChoices,
                    teamAutonomy: params.autonomy ?? run.autonomy,
                    teamMode: params.mode ?? 'standard',
                    teamBudget: params.budget ?? null,
                    teamPermission: params.permission ?? 'full',
                },
            }),
        );
        registerWorkflowHandlers(peer, this.workflows, (mode) =>
            this.#remember({ lastChoices: { ...settings.get().lastChoices, workflowMode: mode } }),
        );
        registerMemberHandlers(peer, this.members);
        registerChiefHandlers(peer, this.chief);

        // Extensions (09) ---------------------------------------------------------------------------------------
        const extensions = this.extensions;
        peer.handle('extension.list', ({ projectId }) => extensions.snapshot(projectId));
        peer.handle('extension.toggle', async (params) => {
            await extensions.toggle(params);
            return ok;
        });
        peer.handle('project.trust', async ({ projectId, trusted }) => {
            await extensions.trust(projectId, trusted);
            return ok;
        });
        peer.handle('plugin.install', ({ source }) => extensions.installPlugin(source));
        peer.handle('plugin.uninstall', async ({ name }) => {
            await extensions.uninstallPlugin(name);
            return ok;
        });
        peer.handle('market.list', () => extensions.markets());
        peer.handle('market.add', ({ source }) => extensions.addMarket(source));
        peer.handle('market.refresh', async ({ name }) => {
            await extensions.refreshMarket(name);
            return ok;
        });
        peer.handle('market.remove', async ({ name }) => {
            await extensions.removeMarket(name);
            return ok;
        });
        peer.handle('mcp.save', async (params) => {
            await extensions.saveMcp(params);
            return ok;
        });
        peer.handle('mcp.remove', async (params) => {
            await extensions.removeMcp(params);
            return ok;
        });
        peer.handle('mcp.discover', ({ projectId }) => extensions.discoverMcp(projectId));
        peer.handle('mcp.import', ({ names, projectId }) => extensions.importMcp(names, projectId));
        peer.handle('mcp.test', ({ name, projectId }) => extensions.testMcp(name, projectId));
        peer.handle('mcp.authorize', async ({ name, projectId }) => {
            await extensions.authorizeMcp(name, projectId);
            return ok;
        });
        peer.handle('turn.compact', async ({ threadId, focus }) => {
            await turns.start(threadId, focus ? `/compact ${focus}` : '/compact', []);
            return { compacted: true };
        });
        peer.handle('turn.cancel', ({ threadId }) => {
            turns.cancel(threadId);
            return ok;
        });

        peer.handle('approval.list', () => approvals.list());
        peer.handle('approval.respond', ({ approvalId, decision, scope, message }) => {
            if (decision === 'delegate_supervisor') {
                this.#remember({ approvals: { reviewer: 'supervisor' } });
                approvals.delegateToSupervisor(approvalId);
                approvals.delegateToSupervisor();
                return ok;
            }
            approvals.respond(approvalId, decision, scope, message);
            return ok;
        });
        peer.handle('rules.list', () => approvals.rules());
        peer.handle('rules.remove', ({ ruleId }) => {
            approvals.removeRule(ruleId);
            return ok;
        });

        const turnContext = async (threadId: string, turnId: string) => {
            const thread = threads.get(threadId);
            const project = await projects.get(thread.projectId);
            const turn = threads.turn(threadId, turnId);
            return { thread, cwd: turns.cwdOf(thread, project), turn };
        };
        const resolveAfterTree = async (cwd: string, after: string, compare?: 'turn' | 'since') =>
            compare === 'since' ? ((await review.snapshot(cwd, 'compare')) ?? after) : after;
        peer.handle('review.turn', async ({ threadId, turnId, compare }) => {
            const { cwd, turn } = await turnContext(threadId, turnId);
            if (!turn?.before || !turn.after) {
                return { files: [], available: false };
            }
            const after = await resolveAfterTree(cwd, turn.after, compare);
            return { files: await review.changes(cwd, turn.before, after), available: true };
        });
        peer.handle('review.file', async ({ threadId, turnId, path: file, compare }) => {
            const { cwd, turn } = await turnContext(threadId, turnId);
            if (!turn?.before || !turn.after) {
                throw new RpcError(RpcErrorCode.NotFound, textOf(TEXT).noCheckpoint);
            }
            const after = await resolveAfterTree(cwd, turn.after, compare);
            const versions = await review.file(cwd, turn.before, after, file);
            return { oldText: versions.oldText, newText: versions.newText, binary: versions.binary };
        });
        peer.handle('review.revert', async ({ threadId, turnId, paths, force }) => {
            if (turns.isRunning(threadId)) {
                throw new RpcError(RpcErrorCode.Rejected, textOf(TEXT).stopToRevert);
            }
            const { cwd, turn } = await turnContext(threadId, turnId);
            if (!turn?.before || !turn.after) {
                throw new RpcError(RpcErrorCode.NotFound, textOf(TEXT).noCheckpointToRevert);
            }
            const targets =
                paths ??
                (await review.changes(cwd, turn.before, turn.after)).flatMap((change) =>
                    change.oldPath ? [change.path, change.oldPath] : [change.path],
                );
            const result = await review.revert(cwd, turn.before, turn.after, targets, force ?? false);
            threads.append(
                threadId,
                'turn.reverted',
                { turnId, paths: [...result.restored, ...result.deleted], conflicts: result.conflicts },
                { turnId },
            );
            return result;
        });

        peer.handle('provider.presets', () => connections.presets());
        peer.handle('provider.connections', () => connections.list());
        peer.handle('provider.save', async (params) => {
            const connection = await connections.save(params);
            const current = settings.get();
            if (!current.defaultModel && connection.models[0] && connection.hasKey) {
                this.#applySettings({ defaultModel: { connectionId: connection.id, model: connection.models[0].id } });
            }
            return connection;
        });
        peer.handle('provider.remove', async ({ connectionId }) => {
            await connections.remove(connectionId);
            const current = settings.get();
            if (current.defaultModel?.connectionId === connectionId) {
                this.#applySettings({ defaultModel: null });
            }
            if (current.fastModel?.connectionId === connectionId) {
                this.#applySettings({ fastModel: null });
            }
            return ok;
        });
        peer.handle('provider.test', ({ connectionId, model }) => connections.test(connectionId, model));
        peer.handle('provider.refreshModels', async ({ connectionId }) => {
            const connection = await connections.refreshModels(connectionId);
            const current = settings.get();
            if (!current.defaultModel && connection.models[0]) {
                this.#applySettings({ defaultModel: { connectionId: connection.id, model: connection.models[0].id } });
            }
            return connection;
        });
        peer.handle('provider.selectModels', ({ connectionId, models }) =>
            connections.selectModels(connectionId, models),
        );
        peer.handle('model.list', () => connections.options());
        peer.handle('provider.detectLocal', () => detectLocalServers(this.#options.fetch ?? fetch));
        peer.handle('engine.list', () => [
            { id: XORA_ENGINE.id, name: XORA_ENGINE.name, kind: 'builtin' as const, available: true },
            ...EXTERNAL_ENGINES.map((engine) => ({
                id: engine.id,
                name: engine.name,
                kind: 'external' as const,
                available: Boolean(engine.command && which(engine.command)),
                ...(engine.command ? { command: [engine.command, ...(engine.args ?? [])].join(' ') } : {}),
                ...(engine.note ? { note: engine.note } : {}),
                ...(engine.homepage ? { homepage: engine.homepage } : {}),
            })),
        ]);

        peer.handle('settings.get', () => settings.get());
        peer.handle('settings.update', ({ patch }) => this.#applySettings(patch));

        peer.handle('prompt.get', ({ scope, projectId, threadId }) => {
            if (scope === 'global') {
                const file = prompts.selectedFile();
                return { text: prompts.readGlobal(), ...(file ? { path: file } : {}) };
            }
            if (scope === 'project') {
                if (!projectId) throw new RpcError(RpcErrorCode.InvalidParams, 'projectId is required');
                return { text: prompts.readProject(projectId), path: prompts.projectFile(projectId) };
            }
            if (!threadId) throw new RpcError(RpcErrorCode.InvalidParams, 'threadId is required');
            return { text: threads.sessionPrompt(threadId) };
        });
        peer.handle('prompt.set', ({ scope, projectId, threadId, text }) => {
            if (scope === 'global') {
                // The prompt in use; with none, the legacy one, which then is.
                const name = prompts.writeGlobal(text);
                if (prompts.selected() !== name) this.#applySettings({ globalPrompt: name });
            } else if (scope === 'project') {
                if (!projectId) throw new RpcError(RpcErrorCode.InvalidParams, 'projectId is required');
                prompts.writeProject(projectId, text);
            } else {
                if (!threadId) throw new RpcError(RpcErrorCode.InvalidParams, 'threadId is required');
                threads.update(threadId, { sessionPrompt: text }, { touch: false });
                threads.append(threadId, 'thread.config', { sessionPrompt: text });
            }
            return ok;
        });
        peer.handle('prompt.effective', ({ threadId }) => this.#effectiveLayers(threads.get(threadId)));
        // The prompt directory (08 §1.4).
        peer.handle('prompt.list', () => ({
            dir: prompts.dir(),
            selected: prompts.selected() ?? null,
            items: prompts.list(),
        }));
        peer.handle('prompt.read', ({ name }) => prompts.read(name));
        peer.handle('prompt.save', ({ name, text, previous }) => {
            const inUse = prompts.selected();
            const renamed = previous === undefined ? undefined : prompts.named(previous);
            const saved = prompts.save(name, text, previous);
            // The prompt in use stays in use under its new name.
            if (renamed !== undefined && renamed === inUse && saved.name !== inUse) {
                this.#applySettings({ globalPrompt: saved.name });
            }
            return saved;
        });
        peer.handle('prompt.remove', ({ name }) => {
            const inUse = prompts.selected();
            const removed = prompts.named(name);
            prompts.remove(removed);
            // None in use rather than a later prompt that happens to get the name.
            if (removed === inUse) this.#applySettings({ globalPrompt: null });
            return ok;
        });
        peer.handle('prompt.select', ({ name }) => {
            this.#applySettings({ globalPrompt: name === null ? null : prompts.named(name) });
            return ok;
        });

        peer.handle('usage.summary', ({ range, groupBy }) =>
            usage.summary(range, groupBy, {
                project: (id) =>
                    this.db.get<{ name: string }>('select name from projects where id = ?', [id])?.name ?? id,
                thread: (id) => threads.find(id)?.title ?? id,
            }),
        );
        peer.handle('usage.thread', ({ threadId }) => usage.thread(threadId));

        peer.handle('terminal.open', async ({ threadId, projectId, cols, rows }) => {
            let cwd: string;
            let key: string;
            if (threadId) {
                const thread = threads.get(threadId);
                cwd = turns.cwdOf(thread, await projects.get(thread.projectId));
                key = threadId;
            } else if (projectId) {
                cwd = projects.rootOf(projectId);
                key = projectId;
            } else {
                throw new RpcError(RpcErrorCode.InvalidParams, 'threadId or projectId is required');
            }
            return this.terminals.open(key, cwd, cols, rows);
        });
        peer.handle('terminal.write', ({ terminalId, data }) => {
            this.terminals.write(terminalId, data);
            return ok;
        });
        peer.handle('terminal.resize', ({ terminalId, cols, rows }) => {
            this.terminals.resize(terminalId, cols, rows);
            return ok;
        });
        peer.handle('terminal.close', ({ terminalId }) => {
            this.terminals.close(terminalId);
            return ok;
        });

        peer.handle('update.status', () => updates.status());
        peer.handle('update.check', () => updates.check());
        peer.handle('update.apply', async () => {
            try {
                await updates.apply(turns.runningCount);
            } catch (error) {
                throw new RpcError(RpcErrorCode.Rejected, error instanceof Error ? error.message : String(error));
            }
            return ok;
        });

        return peer;
    }

    #applySettings(patch: Parameters<SettingsService['update']>[0]) {
        const next = this.settings.update(patch);
        this.bus.broadcast('settings.changed', { settings: next });
        if (patch.language !== undefined) {
            this.#tellShellLanguage();
        }
        if (patch.approvals?.reviewer === 'supervisor') {
            this.approvals.delegateToSupervisor();
        }
        return next;
    }

    /**
     * Keeps what the user chose last (a thread's mode, how a team or workflow run started) as the next default.
     * A change reaches every window the way `settings.update` does.
     */
    #remember(patch: Partial<Settings>): void {
        const current = this.settings.get();
        const changed = Object.entries(patch).some(
            ([key, value]) => JSON.stringify(value) !== JSON.stringify(current[key as keyof Settings]),
        );
        if (changed) {
            this.#applySettings(patch);
        }
    }

    /** The shell's menus, tray and dialogs follow the language setting; an older shell keeps the system's. */
    #tellShellLanguage(): void {
        this.#options.shell.setLanguage(this.settings.get().language).catch(() => undefined);
    }

    /** Engine lookup for threads; external engines arrive in M2. */
    engine(id: string) {
        return engineById(id);
    }

    activity(): { runningTurns: number; pendingApprovals: number; workflowRuns: number; workflowTriggers: number } {
        const workflows = this.workflows.background();
        return {
            runningTurns: this.turns.runningCount,
            pendingApprovals: this.approvals.list().length,
            workflowRuns: workflows.runs,
            // Members' routines are schedules too: they need the app running.
            workflowTriggers: workflows.triggers + this.members.enabledRoutines,
        };
    }

    async dispose(): Promise<void> {
        clearInterval(this.#triggerSync);
        await this.triggers.close().catch(() => undefined);
        await this.turns.endSessions('app_exit');
        this.terminals.dispose();
        this.updates.dispose();
        this.reviewer.dispose();
        this.chief.dispose();
        this.workflows.dispose();
        this.team.dispose();
        this.subagents.dispose();
        this.approvals.dispose();
        await this.turns.dispose();
        await this.memoryExtractor?.flush();
        await this.engines.dispose();
        this.threads.close();
        this.db.close();
    }
}
