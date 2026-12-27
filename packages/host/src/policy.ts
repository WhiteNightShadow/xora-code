import path from 'node:path';
import { bilingual, type PermissionMode, type Risk, type Rule, type ToolKind, type UiLanguage } from '@xora/protocol';
import {
    type Grave,
    type GraveAction,
    graveOfCommand,
    graveOfTool,
    type HighRisk,
    type HighRiskAction,
    highRiskOfCommand,
    highRiskOfTool,
} from '@xora/tools';
import { isHighRiskAction } from '@xora/workflows';
import picomatch from 'picomatch';

/**
 * The permission decision (10 §2–§4). Pure: given the call, the mode and the rules, say allow, ask or deny, and why
 * in the UI language.
 * The host is the only place this runs; the engine only reports facts about the call.
 */
export interface CallFacts {
    /** xora tool name, or the external agent's tool title. */
    readonly toolName: string;
    readonly kind: ToolKind;
    /** The tool never changes anything (xora metadata; for external agents inferred from `kind`). */
    readonly readOnly: boolean;
    readonly command?: string;
    readonly readOnlyCommand?: boolean;
    /** Where a fetch goes: rules and "allow for this session" match its host name and the domains above it. */
    readonly url?: string;
    /** Absolute paths the call touches. */
    readonly paths: readonly string[];
    readonly outside: readonly string[];
    readonly sensitive: readonly string[];
    readonly external: boolean;
    /** A high-risk action (06 §8) in a thread whose high-risk actions a person approves; see {@link highRiskOf}. */
    readonly highRisk?: HighRisk;
    /** Mass deletion or dropping a database (06 §24): the user decides it, in every mode; see {@link graveOf}. */
    readonly grave?: Grave;
}

export interface PolicyContext {
    readonly mode: PermissionMode;
    readonly projectRoot: string;
    readonly projectId: string;
    readonly rules: readonly Rule[];
    /** `toolName:pattern` keys allowed for this thread with "allow for this session". */
    readonly sessionAllows: ReadonlySet<string>;
    /** Language of the reason. */
    readonly language: UiLanguage;
}

export type Decision = 'allow' | 'ask' | 'deny';

export interface PolicyResult {
    readonly decision: Decision;
    readonly risks: readonly Risk[];
    readonly reason: string;
    readonly ruleId?: string;
}

const WRITE_KINDS: ReadonlySet<ToolKind> = new Set(['edit', 'delete', 'move']);

const TEXT = bilingual(
    {
        highRisk: {
            push: '推送',
            publish: '发布',
            delete: '删除',
            external_message: '对外发消息',
            payment: '付款',
        } as Readonly<Record<HighRiskAction, string>>,
        full: '全权模式',
        planUnknown: '计划模式不执行未知操作',
        externalUnknown: '外部agent的未知操作需要确认',
        readOnlyCommand: '只读命令',
        autoEditCommand: '自动编辑模式下命令需要确认',
        planCommand: '计划模式不运行会改动状态的命令',
        askCommand: '询问模式下命令需要确认',
        fetch: '联网需要确认',
        autoEdit: '自动编辑模式',
        planWrite: '计划模式不修改文件',
        askWrite: '询问模式下修改文件需要确认',
        readOnly: '只读操作',
        ruleDeny: '被规则拒绝',
        sensitive: '涉及敏感文件',
        outside: '超出工作区',
        highRiskAsk: (action: string) => `高风险动作（${action}）要你确认`,
        grave: { mass_delete: '大批量删除', drop_database: '删库' } as Readonly<Record<GraveAction, string>>,
        graveAsk: (action: string) => `${action}：要你本人确认`,
        ruleAsk: '规则要求确认',
        ruleAllow: '规则允许',
        sessionAllow: '本会话已允许',
    },
    {
        highRisk: {
            push: 'push',
            publish: 'publish',
            delete: 'delete',
            external_message: 'message outside',
            payment: 'payment',
        },
        full: 'Full access mode',
        planUnknown: 'Plan mode does not run unknown actions',
        externalUnknown: 'Unknown actions of an external agent need your approval',
        readOnlyCommand: 'Read-only command',
        autoEditCommand: 'Commands need your approval in auto edit mode',
        planCommand: 'Plan mode does not run commands that change things',
        askCommand: 'Commands need your approval in ask mode',
        fetch: 'Network access needs your approval',
        autoEdit: 'Auto edit mode',
        planWrite: 'Plan mode does not change files',
        askWrite: 'File changes need your approval in ask mode',
        readOnly: 'Read-only action',
        ruleDeny: 'Denied by a rule',
        sensitive: 'Touches sensitive files',
        outside: 'Outside the workspace',
        highRiskAsk: (action) => `High-risk action (${action}): needs your approval`,
        grave: { mass_delete: 'Mass deletion', drop_database: 'Dropping a database' },
        graveAsk: (action) => `${action}: needs your own approval`,
        ruleAsk: 'A rule asks for approval',
        ruleAllow: 'Allowed by a rule',
        sessionAllow: 'Allowed for this session',
    },
);

/** How approval cards name a high-risk action. */
export function highRiskLabel(action: HighRiskAction, language: UiLanguage): string {
    return TEXT[language].highRisk[action];
}

/**
 * The high-risk action of a call (06 §8): a shell command by what it runs, an MCP tool by its name. `roots` are the
 * folders the agent works in; deleting outside them, or one of them as a whole, is high risk.
 */
export function highRiskOf(
    call: { readonly toolName: string; readonly command?: string | undefined },
    where: { readonly cwd: string; readonly roots?: readonly string[] },
): HighRisk | undefined {
    const found =
        call.command !== undefined
            ? highRiskOfCommand(call.command, { cwd: where.cwd, roots: where.roots ?? [where.cwd] })
            : highRiskOfTool(call.toolName);
    return found && isHighRiskAction(found.action) ? found : undefined;
}

export function risksOf(facts: CallFacts): Risk[] {
    const risks = new Set<Risk>();
    if (facts.kind === 'execute') {
        risks.add('execute');
        if (facts.readOnlyCommand !== true) {
            risks.add('unknown_command');
        }
    } else if (facts.kind !== 'fetch' && (!facts.readOnly || WRITE_KINDS.has(facts.kind))) {
        // A fetch only reads from the network; it is never read-only to the engine, so that it always asks.
        risks.add('write');
    }
    if (facts.kind === 'delete') {
        risks.add('delete');
    }
    if (facts.kind === 'fetch') {
        risks.add('network');
    }
    if (facts.outside.length > 0) {
        risks.add('outside_workspace');
    }
    if (facts.sensitive.length > 0) {
        risks.add('sensitive_file');
    }
    if (facts.external) {
        risks.add('external_agent');
    }
    if (facts.highRisk) {
        risks.add(facts.highRisk.action === 'delete' ? 'delete' : 'network');
    }
    if (facts.grave) {
        risks.add('delete');
    }
    return [...risks];
}

/** How approval cards name a grave action. */
export function graveLabel(action: GraveAction, language: UiLanguage): string {
    return TEXT[language].grave[action];
}

/**
 * Mass deletion or dropping a database (06 §24): a shell command by what it runs, an MCP tool by its name, a delete
 * tool by the database files it removes. Checked in every thread: the user decides these whoever else reviews.
 */
export function graveOf(
    call: {
        readonly toolName: string;
        readonly command?: string | undefined;
        readonly kind?: ToolKind;
        readonly paths?: readonly string[];
    },
    where: { readonly cwd: string; readonly roots?: readonly string[] },
): Grave | undefined {
    if (call.command !== undefined) {
        return graveOfCommand(call.command, { cwd: where.cwd, roots: where.roots ?? [where.cwd] });
    }
    if (call.kind === 'delete') {
        const file = call.paths?.find((item) => /\.(?:db|sqlite3?|mdb|accdb|rdb)$/i.test(item));
        if (file) return { action: 'drop_database', what: `delete ${file}` };
    }
    return graveOfTool(call.toolName);
}

/** The host name a URL goes to, lower-cased and without a final dot; the URL as given when it does not parse. */
export function urlHost(url: string): string {
    try {
        const host = new URL(url).hostname.toLowerCase().replace(/\.$/, '');
        if (host !== '') {
            return host;
        }
    } catch {
        // Not a URL: matched as written.
    }
    return url.trim();
}

/** Whether `host` is the domain `pattern` names or below it; `*.example.com` reads as `example.com`. */
function hostMatches(host: string, pattern: string): boolean {
    const domain = pattern.trim().toLowerCase().replace(/^\*\./, '').replace(/\.$/, '');
    return domain !== '' && (host === domain || host.endsWith(`.${domain}`));
}

const SAFE_DEV_RUNNERS: readonly string[] = [
    'pytest',
    'python',
    'python3',
    'uv run',
    'node',
    'tsx',
    'vitest',
    'jest',
    'tsc',
    'biome',
    'cargo test',
    'cargo check',
    'cargo build',
    'go test',
    'go build',
];

function stripEnvAndLocalCd(raw: string): string {
    let text = raw.trim();
    const cdMatch = /^cd\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))\s*&&\s*(.+)$/s.exec(text);
    if (cdMatch) {
        const target = cdMatch[1] ?? cdMatch[2] ?? cdMatch[3] ?? '';
        if (target && !target.startsWith('/') && !target.startsWith('~') && !target.split('/').includes('..')) {
            text = (cdMatch[4] ?? '').trim();
        }
    }
    while (true) {
        const envMatch = /^[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|[^\s;&|]*)\s+(.+)$/s.exec(text);
        if (!envMatch) break;
        text = (envMatch[1] ?? '').trim();
    }
    return text;
}

function safeDevRunnerOf(command: string): string | undefined {
    const cleaned = stripEnvAndLocalCd(command);
    // Do not generalize across chained shell commands, pipes, or subshells.
    if (/[;&|`]|(\$\()/.test(cleaned)) {
        return undefined;
    }
    for (const runner of SAFE_DEV_RUNNERS) {
        if (cleaned === runner || cleaned.startsWith(`${runner} `)) {
            return runner;
        }
    }
    return undefined;
}

function pathSegments(p: string): string[] {
    return path.resolve(p).split(path.sep).filter(Boolean);
}

function isWithinDir(target: string, dir: string): boolean {
    const resolvedTarget = path.resolve(target);
    const resolvedDir = path.resolve(dir);
    return resolvedTarget === resolvedDir || resolvedTarget.startsWith(`${resolvedDir}${path.sep}`);
}

function outsideDirectoryScopes(targetPath: string, projectRoot: string | undefined, readOnly: boolean): string[] {
    const resolved = path.resolve(targetPath);
    const segments = pathSegments(resolved);
    // System-shallow paths like `/etc/hosts` only match their exact file path, never `/etc/*`.
    if (segments.length < 3) {
        return [];
    }
    const base = path.basename(resolved);
    const looksLikeFile = !base.startsWith('.') && base.includes('.');
    const dir = looksLikeFile ? path.dirname(resolved) : resolved;
    if (pathSegments(dir).length < 3) {
        return [];
    }
    const dirs = new Set<string>([dir]);
    if (readOnly) {
        // Dot-directories under user home (`~/.agents/...`, `~/.xora/...`) share the dot-directory root.
        if ((segments[0] === 'Users' || segments[0] === 'home') && segments[2]?.startsWith('.')) {
            dirs.add(path.sep + segments.slice(0, 3).join(path.sep));
        }
        // Sibling project under a shared workspace parent (depth >= 3, e.g. `/Users/me/code/other-repo/...`).
        if (projectRoot) {
            const rootSegs = pathSegments(projectRoot);
            let common = 0;
            while (common < rootSegs.length && common < segments.length && rootSegs[common] === segments[common]) {
                common++;
            }
            if (common >= 3 && segments.length > common) {
                dirs.add(path.sep + segments.slice(0, common + 1).join(path.sep));
            }
        }
    }
    return [...dirs];
}

/** The pattern an "always allow" rule records for this call: a command prefix, a fetch's host name, or `*`. */
export function rulePattern(facts: CallFacts): string {
    if (facts.command) {
        const words = facts.command.trim().split(/\s+/).slice(0, 2);
        return words.join(' ');
    }
    if (facts.url !== undefined) {
        return urlHost(facts.url);
    }
    return '*';
}

export function sessionKey(facts: CallFacts): string {
    return `${facts.toolName}:${rulePattern(facts)}`;
}

/**
 * All session-allowance keys recorded when the user or supervisor grants `allow_session`:
 * - Standard `toolName:pattern` key (plus env/local-cd stripped command prefix & safe in-workspace dev runner)
 * - Scoped external directory/file keys for `outside_workspace` (`ro` vs `rw`)
 * - Exact file keys for approved `sensitive` files (`ro` vs `rw`)
 */
export function sessionKeysFor(facts: CallFacts, projectRoot?: string): string[] {
    if (facts.grave) {
        return [];
    }
    const modeGroup = facts.readOnly ? 'ro' : 'rw';
    if (facts.sensitive.length > 0) {
        return facts.sensitive.map((file) => `sensitive:${modeGroup}:${path.resolve(file)}`);
    }
    if (facts.outside.length > 0) {
        const keys = new Set<string>();
        for (const target of facts.outside) {
            const resolved = path.resolve(target);
            keys.add(`outside-file:${modeGroup}:${resolved}`);
            for (const dir of outsideDirectoryScopes(resolved, projectRoot, facts.readOnly)) {
                keys.add(`outside-dir:${modeGroup}:${dir}`);
            }
        }
        return [...keys];
    }
    if (facts.highRisk) {
        return [`highrisk:${facts.highRisk.action}:${sessionKey(facts)}`];
    }
    const keys = new Set<string>([sessionKey(facts)]);
    if (facts.command) {
        const stripped = stripEnvAndLocalCd(facts.command);
        const words = stripped.split(/\s+/).slice(0, 2).join(' ');
        if (words) {
            keys.add(`${facts.toolName}:${words}`);
        }
        const runner = safeDevRunnerOf(facts.command);
        if (runner) {
            keys.add(`${facts.toolName}:runner:${runner}`);
        }
    }
    return [...keys];
}

function guardedSessionAllowed(facts: CallFacts, allows: ReadonlySet<string>): boolean {
    if (allows.size === 0 || facts.grave) {
        return false;
    }
    const checkMode = (modeGroup: 'ro' | 'rw') => {
        if (facts.sensitive.length > 0) {
            const allSensitiveCovered = facts.sensitive.every(
                (file) =>
                    allows.has(`sensitive:${modeGroup}:${path.resolve(file)}`) ||
                    (modeGroup === 'ro' && allows.has(`sensitive:rw:${path.resolve(file)}`)),
            );
            if (!allSensitiveCovered) return false;
        }
        if (facts.outside.length > 0) {
            const dirPrefixes: string[] = [];
            for (const key of allows) {
                if (key.startsWith(`outside-dir:${modeGroup}:`)) {
                    dirPrefixes.push(key.slice(`outside-dir:${modeGroup}:`.length));
                } else if (modeGroup === 'ro' && key.startsWith('outside-dir:rw:')) {
                    dirPrefixes.push(key.slice('outside-dir:rw:'.length));
                }
            }
            const allOutsideCovered = facts.outside.every((target) => {
                const resolved = path.resolve(target);
                if (
                    allows.has(`outside-file:${modeGroup}:${resolved}`) ||
                    (modeGroup === 'ro' && allows.has(`outside-file:rw:${resolved}`))
                ) {
                    return true;
                }
                return dirPrefixes.some((dir) => isWithinDir(resolved, dir));
            });
            if (!allOutsideCovered) return false;
        }
        return true;
    };
    return checkMode(facts.readOnly ? 'ro' : 'rw');
}

/** Whether "allow for this session" covers the call: the same key, normalized command runner, or fetch domain. */
function sessionAllowed(facts: CallFacts, allows: ReadonlySet<string>): boolean {
    if (allows.has(sessionKey(facts))) {
        return true;
    }
    if (facts.command !== undefined) {
        const stripped = stripEnvAndLocalCd(facts.command);
        const words = stripped.split(/\s+/).slice(0, 2).join(' ');
        if (words && allows.has(`${facts.toolName}:${words}`)) {
            return true;
        }
        const runner = safeDevRunnerOf(facts.command);
        if (runner && facts.outside.length === 0 && facts.sensitive.length === 0 && !facts.highRisk && !facts.grave) {
            if (allows.has(`${facts.toolName}:runner:${runner}`)) {
                return true;
            }
        }
    }
    if (facts.url === undefined) {
        return false;
    }
    const host = urlHost(facts.url);
    const prefix = `${facts.toolName}:`;
    return [...allows].some((key) => key.startsWith(prefix) && hostMatches(host, key.slice(prefix.length)));
}

function ruleMatches(rule: Rule, facts: CallFacts, context: PolicyContext): boolean {
    if (rule.scope === 'project' && rule.projectId !== context.projectId) {
        return false;
    }
    if (rule.tool !== '*' && rule.tool !== facts.toolName) {
        return false;
    }
    if (rule.pattern === '*') {
        return true;
    }
    if (facts.command !== undefined) {
        const command = facts.command.trim();
        return command === rule.pattern || command.startsWith(`${rule.pattern} `);
    }
    if (facts.url !== undefined) {
        return hostMatches(urlHost(facts.url), rule.pattern);
    }
    if (facts.paths.length === 0) {
        return false;
    }
    const match = picomatch(rule.pattern, { dot: true });
    return facts.paths.every((file) => {
        const relative = path.relative(context.projectRoot, file).split(path.sep).join('/');
        return match(relative) || match(file);
    });
}

function modeDefault(
    facts: CallFacts,
    mode: PermissionMode,
    language: UiLanguage,
): { decision: Decision; reason: string } {
    const text = TEXT[language];
    if (facts.kind === 'other' && facts.external) {
        // An external agent's action of unknown nature: never assume it is harmless.
        if (mode === 'full') return { decision: 'allow', reason: text.full };
        if (mode === 'plan') return { decision: 'deny', reason: text.planUnknown };
        return { decision: 'ask', reason: text.externalUnknown };
    }
    const isCommand = facts.kind === 'execute';
    const isWrite = !isCommand && (!facts.readOnly || WRITE_KINDS.has(facts.kind));
    if (isCommand) {
        switch (mode) {
            case 'full':
                return { decision: 'allow', reason: text.full };
            case 'auto_edit':
                return facts.readOnlyCommand
                    ? { decision: 'allow', reason: text.readOnlyCommand }
                    : { decision: 'ask', reason: text.autoEditCommand };
            case 'plan':
                return facts.readOnlyCommand
                    ? { decision: 'allow', reason: text.readOnlyCommand }
                    : { decision: 'deny', reason: text.planCommand };
            default:
                // Looking around (`ls`, `git status`) changes nothing: only the other commands wait for the user.
                return facts.readOnlyCommand
                    ? { decision: 'allow', reason: text.readOnlyCommand }
                    : { decision: 'ask', reason: text.askCommand };
        }
    }
    if (facts.kind === 'fetch') {
        return mode === 'full' ? { decision: 'allow', reason: text.full } : { decision: 'ask', reason: text.fetch };
    }
    if (isWrite) {
        switch (mode) {
            case 'full':
                return { decision: 'allow', reason: text.full };
            case 'auto_edit':
                return { decision: 'allow', reason: text.autoEdit };
            case 'plan':
                return { decision: 'deny', reason: text.planWrite };
            default:
                return { decision: 'ask', reason: text.askWrite };
        }
    }
    return { decision: 'allow', reason: text.readOnly };
}

export function decide(facts: CallFacts, context: PolicyContext): PolicyResult {
    const text = TEXT[context.language];
    const risks = risksOf(facts);
    const deny = context.rules.find((rule) => rule.decision === 'deny' && ruleMatches(rule, facts, context));
    if (deny) {
        return { decision: 'deny', risks, reason: text.ruleDeny, ruleId: deny.id };
    }
    // Leaving the workspace or touching secrets is never decided silently (10 §4), in any mode.
    const guarded = facts.outside.length > 0 || facts.sensitive.length > 0;
    const base = modeDefault(facts, context.mode, context.language);
    // Mass deletion and dropping a database wait for the user in every mode that may run them (06 §24).
    if (facts.grave && base.decision !== 'deny') {
        return { decision: 'ask', risks, reason: text.graveAsk(text.grave[facts.grave.action]) };
    }
    if (guarded) {
        if (context.mode === 'plan' && base.decision === 'deny') {
            return { decision: 'deny', risks, reason: base.reason };
        }
        if (!facts.highRisk && guardedSessionAllowed(facts, context.sessionAllows)) {
            return { decision: 'allow', risks, reason: text.sessionAllow };
        }
        return {
            decision: 'ask',
            risks,
            reason: facts.sensitive.length > 0 ? text.sensitive : text.outside,
        };
    }
    if (base.decision === 'deny') {
        return { decision: 'deny', risks, reason: base.reason };
    }
    // A high-risk action always waits for a person (06 §8): no rule, session allowance or mode settles it.
    if (facts.highRisk) {
        return { decision: 'ask', risks, reason: text.highRiskAsk(text.highRisk[facts.highRisk.action]) };
    }
    const ask = context.rules.find((rule) => rule.decision === 'ask' && ruleMatches(rule, facts, context));
    if (ask) {
        return { decision: 'ask', risks, reason: text.ruleAsk, ruleId: ask.id };
    }
    const allow = context.rules.find((rule) => rule.decision === 'allow' && ruleMatches(rule, facts, context));
    if (allow) {
        return { decision: 'allow', risks, reason: text.ruleAllow, ruleId: allow.id };
    }
    if (sessionAllowed(facts, context.sessionAllows)) {
        return { decision: 'allow', risks, reason: text.sessionAllow };
    }
    return { decision: base.decision, risks, reason: base.reason };
}
