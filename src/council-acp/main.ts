// council-acp daemon main entry（部署组成件）
// 溯源：daemon.ts 为库件（零 main 启动面）——ExecStart 直跑 39ms 静默退实锚（河源部署 §1514，
// 2026-12-29）。本薄壳由 SDE 跨域代补（先例：87cfbd1 形，CTO 2026-12-29 裁认·候 FSD 复认）。
// 零绑定常驻：startCouncilAcpDaemon 内部 `await new Promise<void>(() => {})` 守护。
import { resolveCouncilAcpConfig, startCouncilAcpDaemon } from './daemon.js';

await startCouncilAcpDaemon(resolveCouncilAcpConfig());
