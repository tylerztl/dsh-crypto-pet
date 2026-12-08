/**
 * 气泡与悬浮提示的渲染：工作状态 / 碎碎念 / 余额三段内容共用一个气泡槽，按优先级择一显示。
 *
 * PetSprite 由 sprite.js 定义，本文件只往原型上挂方法，必须在其后加载。
 * 只读实例状态，除 DOM 与 syncInputBusy() 之外不写任何字段。
 * @module dsh-crypto-pet/runtime/electron-helper/sprite-bubble
 */
'use strict';

Object.assign(PetSprite.prototype, {
  setTip(on) {
    // 总开关（main.nameTooltipEnabled）：false 时任何来源都不显示；缺键按显示处理。
    // 门控放在这里而不是各调用点：它既是 input.js 跟随命中区的入口，也是菜单/弹窗的收起入口。
    const next = !!on && !(config && config.nameTooltipEnabled === false);
    if (next === this.tipOn) return;
    this.tipOn = next;
    this.renderTip();
  },

  /**
   * 悬浮提示渲染：文本 = 宠物显示名（宿主已保证非空）；位置 = 光标右下（装不下自动翻边），
   * 摆位判据与浏览器端共用 shared 的 tooltipPlacement。
   *
   * 光标存的是视口坐标，而提示是 position:fixed、DOM 坐标相对窗口，所以这里减掉窗口原点。
   * 存视口坐标而非窗口坐标，是因为窗口会随宠物移动：只在这里按当前原点重算一次，贴光标不会漂。
   */
  renderTip() {
    if (this.tip.textContent !== this.pet.name) this.tip.textContent = this.pet.name;
    const cursor = this.tipCursor;
    if (cursor) {
      const winX = this.pos.x - this.winOffset.x;
      const winY = this.pos.y - this.winOffset.y;
      const winW = this.size + this.margin.l + this.margin.r;
      const winH = this.winH + this.margin.t + this.margin.b;
      // 允许显示范围 = 窗口 ∩ 光标所在屏的工作区：只按窗口夹会画到屏幕外，只按工作区夹会落到
      // 窗口外（html/body 是 overflow:hidden，一样看不见）。
      const area = S.resolveRect(WORK_AREAS, cursor.x, cursor.y) ?? { x: winX, y: winY, width: winW, height: winH };
      const x0 = Math.max(winX, area.x);
      const y0 = Math.max(winY, area.y);
      const x1 = Math.min(winX + winW, area.x + area.width);
      const y1 = Math.min(winY + winH, area.y + area.height);
      const p = S.tooltipPlacement(
        { x: cursor.x - winX, y: cursor.y - winY },
        { w: this.tip.offsetWidth, h: this.tip.offsetHeight },
        { x: x0 - winX, y: y0 - winY, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) },
        this.size * S.TOOLTIP_GAP_RATIO,
      );
      this.tip.style.left = p.x + 'px';
      this.tip.style.top = p.y + 'px';
    }
    this.tip.classList.toggle('is-on', this.tipOn);
    window.__dshCryptoPetDebug.tooltipOn = this.tipOn;
  },
  renderBubble() {
    // 单槽：现在只剩说话气泡（碎碎念 / 命令气泡 / 对话回复），其余槽位随余额/天气/工作状态一起移除。
    const whisperOn = !!(this.whisperOn && this.whisperView);
    this.bubbleSlot = whisperOn ? 'whisper' : 'none';
    // 配图两种形态二选一：url 用完整地址，image 按素材根拼表情包路径；样式/class 共用。
    const whisperImg = whisperOn
      ? this.whisperUrl
        ? S.createMemeImageFromUrl(this.whisperUrl)
        : S.createMemeImage(this.whisperImage, BASE, this.assetRoot)
      : null;
    this.bubble.classList.toggle('is-whisper', whisperOn);
    this.bubble.classList.toggle(S.MEME_BUBBLE_CLASS, !!whisperImg);
    this.bubble.classList.remove('is-expanded', 'is-tier', 'is-clickable');
    if (!whisperOn) {
      this.bubble.classList.remove('is-on');
      window.__dshCryptoPetDebug.lastBubbleTitle = '';
      this.syncInputBusy(); // 气泡没了 → 撤销它的控件矩形与 busy 标记（否则整窗还留着可点区域）
      return;
    }
    this.bubble.innerHTML = '';
    if (whisperImg) this.bubble.appendChild(whisperImg);
    const line = document.createElement('div');
    line.textContent = this.whisperView[0]?.text ?? '';
    this.bubble.appendChild(line);
    // 语音状态角标：idle 时什么都不加；failed 用静音喇叭，表示这句没念出来
    const voice = S.getVoiceState();
    if (voice !== 'idle') {
      S.injectMemeBubbleCss(); // 角标样式与配图同一份 CSS，两端共用
      const badge = document.createElement('span');
      badge.className =
        'dsh-crypto-pet-voice-badge' +
        (voice === 'loading' ? ' is-loading' : '') +
        (voice === 'failed' ? ' is-failed' : '');
      badge.setAttribute('aria-hidden', 'true');
      if (voice === 'ready') badge.textContent = '🔊';
      else if (voice === 'failed') badge.textContent = '🔇';
      this.bubble.appendChild(badge);
    }
    this.bubble.classList.add('is-clickable');
    this.bubble.classList.add('is-on');
    window.__dshCryptoPetDebug.lastBubbleTitle = this.bubble.textContent.slice(0, 60);
    // 气泡内容/尺寸变了 → 重报控件矩形并同步 busy 标记。这里是所有显隐与换内容的汇聚点。
    this.syncInputBusy();
  },
});
