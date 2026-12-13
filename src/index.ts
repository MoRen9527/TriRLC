import { readFileSync, unlinkSync } from 'node:fs';
import { readEnv } from './config/env.js';
import { LocalRuntimeDaemon } from './runtime/daemon.js';
import { createTriRLCApp } from './server/app.js';
import { installCrashHandlers } from './crash-handler.js';
import { PID_FILE, pidFileFor } from './paths.js';
// REQ-018: daemon owns its PID file — register after listen, unregister on exit.
import { registerPid, unregisterPid } from './pidfile.js';
import { configureKnowledgePathResolver } from '@trimetaverse/tricode';
import { getKnowledgeDbPath as knowledgeDbPathResolver, enforceProjectIsolation as enforceKnowledgeIsolation } from './project/multi-project-router.js';

// ── Tool registration (CC-equivalent tools) ──
// Register before daemon starts accepting agent traffic.
import { registerReadTool } from './tools/file-read.js';
import { registerWriteTool } from './tools/file-write.js';
import { registerEditTool } from './tools/file-edit.js';
import { registerGlobTool } from './tools/file-glob.js';
import { registerGrepTool } from './tools/file-grep.js';
// P2-Batch1-#2: TodoWrite tool + TaskCreate/TaskList/TaskUpdate
import { registerTodoWriteTool, registerTaskTools } from './tools/todo-write.js';
// P1: SendMessageTool (teammate messaging)
import { registerSendMessageTool } from './tools/send-message.js';
// P1: AgentTool (sub-agent capability leap)
import { registerAgentTool } from './tools/agent-tool.js';
// P2-Batch1-#7: LS tool
import { registerLSTool } from './tools/file-ls.js';
// P2 #1: SkillTool (skills loading and execution)
import { registerSkillTool, registerSkillForTool, getRegisteredSkillNames } from './tools/skill-tool.js';
// P2 #2: AskUserQuestionTool (user interaction)
import { registerAskUserQuestionTool } from './tools/ask-user-question-tool.js';
// P2 #1: skills directory loader (fills SkillTool registry)
import { loadSkills, initBundledSkills, getBundledSkills } from './skills/index.js';

async function main(): Promise<void> {
  const env = readEnv();

  // Register CC-equivalent tools (globally via agent-core)
  registerReadTool();
  registerWriteTool();
  registerEditTool();
  registerGlobTool();
  registerGrepTool();
  // P2-Batch1-#2: TodoWrite + Task tools
  registerTodoWriteTool();
  registerTaskTools();
  // P1: SendMessageTool (teammate messaging)
  registerSendMessageTool();
  // P1: AgentTool (sub-agent capability leap)
  registerAgentTool();
  // P2-Batch1-#7: LS tool
  registerLSTool();
  // P2 #1: SkillTool (skills loading and execution)
  registerSkillTool();
  // Load skills from .claude/skills and register them so SkillTool calls resolve
  // (without this, the registry stays empty and every skill call returns Unknown).
  try {
    const loadedSkills = await loadSkills(env.cwd);
    for (const skill of loadedSkills) {
      registerSkillForTool(skill.name, {
        getPromptForCommand: skill.getPromptForCommand,
        description: skill.description,
        allowedTools: skill.allowedTools,
        model: skill.model,
      });
    }
    console.log(`[trirlc] skills: ${loadedSkills.length} loaded into SkillTool registry`);
  } catch (err) {
    console.warn('[trirlc] skills load failed (continuing):', (err as Error).message);
  }
  // P3: bundled skills (absorbed from CC src/skills/bundled) — always available
  try {
    initBundledSkills();
    const bundled = getBundledSkills();
    for (const skill of bundled) {
      // Directory-loaded skills take precedence over bundled defaults
      if (getRegisteredSkillNames().includes(skill.name)) continue;
      registerSkillForTool(skill.name, {
        getPromptForCommand: skill.getPromptForCommand,
        description: skill.description,
        allowedTools: skill.allowedTools ?? [],
        model: skill.model,
      });
    }
    console.log(`[trirlc] bundled skills: ${bundled.map((s) => s.name).join(', ')}`);
  } catch (err) {
    console.warn('[trirlc] bundled skills init failed (continuing):', (err as Error).message);
  }
  // P2 #2: AskUserQuestionTool (user interaction)
  registerAskUserQuestionTool();
  console.log('[trirlc] registered 14 CC-equivalent tools: Read, Write, Edit, Glob, Grep, LS, TodoWrite, TaskCreate, TaskList, TaskUpdate, SendMessage, AgentTool, SkillTool, AskUserQuestionTool');

  // P6: Plan mode tools (EnterPlanMode + ExitPlanMode)
  import('./tools/plan-mode.js').then(
    ({ registerPlanModeTools }) => {
      registerPlanModeTools();
      console.log('[trirlc] P6: plan mode tools registered (EnterPlanMode, ExitPlanMode)');
    },
    (err) => console.warn('[trirlc] plan mode tools registration failed:', (err as Error).message),
  );

  // P6: Load persisted permission rules before daemon starts accepting requests
  try {
    const { initPermissionStore } = await import('./server/interactions.js');
    initPermissionStore();
  } catch (err) {
    console.warn('[trirlc] permission store init failed (continuing):', (err as Error).message);
  }

  // Start local runtime daemon (heartbeat, node registration)
  const daemon = new LocalRuntimeDaemon(env);
  await daemon.start();

  // Start HTTP server for TriPilot/TriCode connectivity
  // P6: MCP init
  try {
    const { McpClientManager } = await import('./mcp/mcp-client.js');
    const { loadMCPServerConfigs } = await import('./mcp/mcp-config.js');
    const { setMcpClientManager, registerMCPTool } = await import('./tools/mcp-tool.js');
    const mcpConfigs = loadMCPServerConfigs(env.cwd);
    if (mcpConfigs.length > 0) {
      const mcp = new McpClientManager();
      await mcp.connectAll(mcpConfigs);
      setMcpClientManager(mcp);
      registerMCPTool();
      console.log(`[trirlc] P6: MCP ready (${mcp.totalToolCount()} tools)`);
    }
  } catch (e) { console.warn('[trirlc] MCP init failed:', (e as Error).message); }

  // LG-035 注入器架构：宿主 router 实现注入共用包（knowledge 路径公式/隔离语义保真）
  configureKnowledgePathResolver({
    getKnowledgeDbPath: (projectRoot?: string) => knowledgeDbPathResolver(projectRoot),
    enforceProjectIsolation: (projectRoot: string, dbPath: string) => enforceKnowledgeIsolation(projectRoot, dbPath),
  });

  const app = createTriRLCApp(env);
  await app.start();

  // REQ-018: the daemon registers its own PID after the server is listening.
  // The CLI no longer writes the PID file on spawn — this is the single
  // source of truth for "where is the daemon" (works for `trirlc run` too).
  try {
    await registerPid(app.port);
  } catch (err) {
    console.warn('[trirlc] PID registration failed (continue):', (err as Error).message);
  }

  console.log(`[trirlc] ready — node=${env.nodeId} port=${app.port} pid=${process.pid}`);

  // ── Graceful shutdown (Windows + Linux compatible) ──
  // On Windows, SIGTERM from process.kill() maps to TerminateProcess.
  // On Linux, SIGTERM is a standard graceful shutdown signal.
  // The /shutdown POST endpoint provides an alternative for Windows.
  const shutdown = async (signal: string) => {
    console.log(`[trirlc] received ${signal}, shutting down gracefully...`);
    try {
      await app.stop();
      await daemon.stop();
      await unregisterPid(app.port);
      console.log('[trirlc] shutdown complete');
    } catch (err) {
      console.error('[trirlc] shutdown error:', err instanceof Error ? err.message : String(err));
    }
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  // 补窗 2026-10-11 件A（TriMLC fc44904 同构回流）：全局崩溃 handler——运行期异步未捕获
  // 异常→crash.log 结构化日志（env.dataDir 下）+受控 exit(1) 交 watchdog revive（pidfile
  // 由下方 exit 钩子清）。收口「零 handler 静默 crash」同源缺口；TRILC_CRASH_LOG_ONLY=1 回滚通道。
  installCrashHandlers({ logDir: env.dataDir });

  // Synchronous fallback so the PID file is cleaned even if shutdown()
  // above never runs to completion (e.g. uncaught error path exits).
  // SIGKILL cannot be caught — the CLI's stale-pid logic covers that case.
  process.on('exit', () => {
    // 2026-09-18 端口命名空间：清自己 port 文件（legacy 单文件保留兼容读；
    // 内容仍是本进程才清——双 daemon 共存防互删）。
    for (const target of [pidFileFor(app.port), PID_FILE]) {
      try {
        const content = readFileSync(target, 'utf-8');
        if (parseInt(content.trim(), 10) === process.pid) {
          unlinkSync(target);
        }
      } catch {
        // no PID file or it names another process — leave it alone
      }
    }
  });
}

try {
  await main();
} catch (error) {
  console.error('[trirlc] failed to start', error);
  throw error;
}