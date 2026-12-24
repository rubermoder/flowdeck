import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { profileFor } from './preferences.mjs';
import { publishWorkbenchMessage } from './messages.mjs';

function todayOffset(days = 0) {
  const d = new Date(Date.now() + days * 86400_000 + 8 * 3600_000);
  return d.toISOString().slice(0, 10);
}

export async function ensureSeedData(directory) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const wbFile = join(directory, 'workbench.json');
  if (!existsSync(wbFile)) {
    const initialTools = {
      groups: ['总控台', '开发工具', '效率协同', '影音阅读'],
      tools: [
        { id: 'github', title: 'GitHub', description: '代码托管与协作', group: '总控台', url: 'https://github.com', icon: false },
        { id: 'docker-hub', title: 'Docker Hub', description: '容器镜像仓库', group: '总控台', url: 'https://hub.docker.com', icon: false },
        { id: 'cloudflare', title: 'Cloudflare', description: 'DNS 与边缘网络', group: '总控台', url: 'https://dash.cloudflare.com', icon: false },
        { id: 'vercel', title: 'Vercel', description: '前端部署与预览', group: '总控台', url: 'https://vercel.com', icon: false },
        { id: 'linear', title: 'Linear', description: '研发需求与迭代', group: '总控台', url: 'https://linear.app', icon: false },
        { id: 'google', title: 'Google', description: 'www.google.com', group: '总控台', url: 'https://www.google.com', icon: false },
        { id: 'mdn', title: 'MDN Docs', description: 'Web 标准文档', group: '总控台', url: 'https://developer.mozilla.org', icon: false },
        { id: 'excalidraw', title: 'Excalidraw', description: '架构草图与白板', group: '总控台', url: 'https://excalidraw.com', icon: false },
        { id: 'grafana', title: 'Grafana', description: '指标大盘与日志观测', group: '总控台', url: 'https://grafana.com', icon: false },
        { id: 'portainer', title: 'Portainer', description: '容器编排与状态管理', group: '总控台', url: 'https://www.portainer.io', icon: false },
        { id: 'uptime', title: 'Uptime Kuma', description: '服务可用性巡检', group: '总控台', url: 'https://uptime.kuma.pet', icon: false },
        { id: 'vscode-web', title: 'VS Code Web', description: '浏览器轻量化 IDE', group: '开发工具', url: 'https://vscode.dev', icon: false },
        { id: 'npm', title: 'npm Registry', description: 'JavaScript 包管理', group: '开发工具', url: 'https://www.npmjs.com', icon: false },
        { id: 'tailwind', title: 'Tailwind CSS', description: '原子化样式文档', group: '开发工具', url: 'https://tailwindcss.com', icon: false },
        { id: 'lucide', title: 'Lucide Icons', description: '开源矢量图标库', group: '开发工具', url: 'https://lucide.dev', icon: false },
        { id: 'regex101', title: 'Regex101', description: '正则在线调试', group: '开发工具', url: 'https://regex101.com', icon: false },
        { id: 'jsoncrack', title: 'JSON Crack', description: 'JSON 结构可视化', group: '开发工具', url: 'https://jsoncrack.com', icon: false },
        { id: 'notion', title: 'Notion', description: '知识库与项目文档', group: '效率协同', url: 'https://www.notion.so', icon: false },
        { id: 'figma', title: 'Figma', description: '界面设计与原型', group: '效率协同', url: 'https://www.figma.com', icon: false },
        { id: 'raycast', title: 'Raycast', description: '效率启动器与扩展', group: '效率协同', url: 'https://www.raycast.com', icon: false },
        { id: 'obsidian', title: 'Obsidian', description: '本地双链笔记', group: '效率协同', url: 'https://obsidian.md', icon: false },
        { id: 'youtube', title: 'YouTube', description: '视频与技术频道', group: '影音阅读', url: 'https://www.youtube.com', icon: false },
        { id: 'hackernews', title: 'Hacker News', description: '开发者社区头条', group: '影音阅读', url: 'https://news.ycombinator.com', icon: false },
        { id: 'bilibili', title: 'Bilibili', description: '视频与科技区', group: '影音阅读', url: 'https://www.bilibili.com', icon: false },
        { id: 'spotify', title: 'Spotify', description: '专注背景音乐', group: '影音阅读', url: 'https://open.spotify.com', icon: false },
      ],
    };
    await writeFile(wbFile, JSON.stringify(initialTools, null, 2) + '\n', { mode: 0o600 });
  }

  const { dir, file } = profileFor(directory, { id: 'owner' });
  if (!existsSync(file)) {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const seedPrefs = {
      appearance: {
        scene: 'lake',
        autoContrast: true,
        seconds: true,
        transparency: 68,
        radius: 25,
        gap: 14,
        iconSize: 44,
        showDescription: true,
        hover: true,
      },
      layout: {
        groups: ['总控台', '开发工具', '效率协同', '影音阅读'],
        widgets: [
          { id: 'widget-cal-demo', kind: '日历', group: '总控台', position: { column: 1, row: 1, columns: 7 } },
          { id: 'widget-todo-demo', kind: '待办', group: '总控台', position: { column: 3, row: 1, columns: 7 } },
          { id: 'widget-dev-demo', kind: '设备状态', group: '总控台', position: { column: 6, row: 1, columns: 7 } },
        ],
        sizes: {
          'widget-cal-demo': '2x4',
          'widget-todo-demo': '2x4',
          'widget-dev-demo': '2x3',
        },
        positions: {
          'widget-cal-demo': { column: 1, row: 1, columns: 7 },
          'widget-todo-demo': { column: 3, row: 1, columns: 7 },
          'github': { column: 5, row: 1, columns: 7 },
          'docker-hub': { column: 5, row: 2, columns: 7 },
          'cloudflare': { column: 5, row: 3, columns: 7 },
          'vercel': { column: 5, row: 4, columns: 7 },
          'linear': { column: 5, row: 5, columns: 7 },
          'widget-dev-demo': { column: 6, row: 1, columns: 7 },
          'google': { column: 1, row: 5, columns: 7 },
          'mdn': { column: 2, row: 5, columns: 7 },
          'excalidraw': { column: 6, row: 4, columns: 7 },
          'grafana': { column: 7, row: 4, columns: 7 },
          'portainer': { column: 6, row: 5, columns: 7 },
          'uptime': { column: 7, row: 5, columns: 7 },
        },
        folders: [
          { id: 'folder-0000000000000001', name: '云与部署', group: '开发工具', items: ['vscode-web', 'npm', 'tailwind', 'lucide'] },
        ],
      },
      desk: {
        tasks: [
          { id: 'demo-task-1', text: '整理季度架构评审文档', date: todayOffset(0), done: false, doing: true, priority: 1 },
          { id: 'demo-task-2', text: '检查测试环境容器镜像更新', date: todayOffset(1), done: false, priority: 2 },
          { id: 'demo-task-3', text: '补充自动化备份告警脚本', date: todayOffset(3), done: false, priority: 3 },
          { id: 'demo-task-4', text: '完成 FlowDeck 初始化配置', date: todayOffset(0), done: true, completedAt: Date.now() - 3600_000 },
        ],
      },
    };
    await writeFile(file, JSON.stringify(seedPrefs, null, 2) + '\n', { mode: 0o600 });

    await publishWorkbenchMessage(directory, {
      recipient: 'owner',
      source: 'FlowDeck',
      kind: 'notice',
      title: '欢迎使用 FlowDeck 工作台',
      text: '已为你准备好示例分页、动态壁纸、日历、待办看板与设备监控。\n\n你可以通过右上角齿轮自由定制壁纸与布局，或使用 `POST /api/workbench/messages/publish` 推送自定义告警与日报。',
    }).catch(() => {});

    await publishWorkbenchMessage(directory, {
      recipient: 'owner',
      source: '监控巡检',
      kind: 'report',
      title: '每日系统健康汇总',
      text: '所有核心节点运行平稳：\n\n- CPU 平均负载 14%\n- 内存使用率 52%\n- 磁盘剩余空间充足',
      group: { type: 'task', id: 'daily-health', title: '每日系统健康汇总' },
    }).catch(() => {});
  }

  const calFile = join(directory, 'calendar-events.json');
  if (!existsSync(calFile)) {
    const base = Date.parse(todayOffset(0) + 'T00:00:00+08:00');
    const events = [
      { id: 'ev-demo-1', version: 'v1', title: '周度产品与工程同步会', source: '默认日历', editable: true, start: base + 10 * 3600_000, end: base + 11 * 3600_000, allDay: false },
      { id: 'ev-demo-2', version: 'v1', title: '版本发布窗口', source: '默认日历', editable: true, start: base + 86400_000 + 15 * 3600_000, end: base + 86400_000 + 16 * 3600_000, allDay: false },
    ];
    await writeFile(calFile, JSON.stringify(events, null, 2) + '\n', { mode: 0o600 });
  }
}
