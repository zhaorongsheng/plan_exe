// Agent 注册表初始化：引入所有 Agent 实现并注册。
import { registerAgent } from './agentCli.js';
import { claudeCodeCli } from './claudeCode.js';

registerAgent(claudeCodeCli);
