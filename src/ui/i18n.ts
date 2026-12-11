export type Lang = "en" | "zh";

const zh: Record<string, string> = {
  tagline: "节点式生成艺术工作室",
  templates: "模板 ▾",
  fit: "适应视图",
  layout: "自动布局",
  save: "保存 JSON",
  open: "打开",
  share: "分享链接",
  libraryHint: "双击节点即可添加，或把它拖到画布上。",
  output: "输出",
  exportPng: "导出 PNG",
  record: "● 录制 6 秒 WebM",
  mobileNote: "AetherFlow 是为桌面屏幕和鼠标 / 触控板设计的节点编辑器。",
  helpIntro:
    "通过连线把节点组合起来生成图像。每个节点为每个像素计算一个值，Output 节点显示最终结果。从输出端口（右侧）拖到输入端口（左侧）即可连接。",
  kAdd: "双击左侧节点",
  kAddD: "添加节点",
  kDrag: "拖动节点标题",
  kDragD: "移动节点",
  kWire: "从端口拖出",
  kWireD: "连接；拖到已占用的输入上会替换原连线",
  kCanvas: "拖动空白画布 / 滚轮",
  kCanvasD: "平移 / 缩放",
  kDel: "删除选中节点",
  kDup: "复制选中节点",
  kUndo: "撤销 / 重做",
  kPlay: "播放 / 暂停动画",
  kFit: "适应视图",
  close: "关闭",
};

export function applyLang(lang: Lang): void {
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n!;
    if (!el.dataset.en) el.dataset.en = el.textContent ?? "";
    el.textContent = lang === "zh" ? (zh[key] ?? el.dataset.en) : el.dataset.en;
  });
}
