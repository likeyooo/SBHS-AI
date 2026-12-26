import { $, esc, human } from './ui.js';
import { reportDay } from './archive.js';

export function describeTime(r) {
  return human(reportDay(r)) + ' · ' + new Date(r.createdAt).toLocaleTimeString('zh-CN',
    {hour:'2-digit',minute:'2-digit',hour12:false});
}

export function inspectPair(rows, modal, dialogTitle) {
  function selected(name) {
    const index = Number($('.thumbs [aria-pressed="true"][data-side="' + name + '"]')?.dataset.i ?? 0);
    return { report:rows[name], index };
  }
  const before = selected('b'), after = selected('a');
  function caption(item, label) {
    return `<div><b>${label} · 照片 ${item.index+1}</b><small>${esc(item.report.spot || item.report.house.name)}</small>
      <small>${describeTime(item.report)}</small></div>`;
  }
  modal(dialogTitle('滑动对照') + `<div class="pair-labels">${caption(before,'左侧') + caption(after,'右侧')}</div>
    <div class="pair-canvas">
      <canvas id="diff" width="1240" height="840" aria-label="两张已选照片，拖动分隔线切换"></canvas>
      <input type="range" min="0" max="100" step="1" value="50" aria-label="左侧照片显示比例" id="split">
    </div>
    <p class="hint">左右拖动图片，或用方向键移动分隔线。照片按原比例展示，角度与距离可能不同，不能据此测量变化。</p>`,
    'large-dialog');
  const canvas = $('#diff'), input = $('#split');
  const ctx = canvas.getContext('2d');
  const left = $('.compare-images[data-side="b"] img');
  const right = $('.compare-images[data-side="a"] img');
  const w = canvas.width, h = canvas.height;
  function paint(image) {
    const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
    const sw = scale * image.naturalWidth, sh = scale * image.naturalHeight;
    ctx.fillStyle = '#e4ebe6';
    ctx.fillRect(0,0,w,h);
    ctx.drawImage(image,(w-sw)/2,(h-sh)/2,sw,sh);
  }
  function draw() {
    if (!left.naturalWidth || !right.naturalWidth) return;
    const x = w * Number(input.value) / 100;
    input.setAttribute('aria-valuetext','左侧 ' + input.value + '%');
    paint(right);
    ctx.save();
    ctx.beginPath(); ctx.rect(0,0,x,h); ctx.clip();
    paint(left);
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.fillRect(x-3,0,6,h);
    ctx.fillStyle = '#124a3d';
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x,h/2,42,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    for (const sign of [-1,1]) {
      ctx.moveTo(x+sign*9,h/2-10); ctx.lineTo(x+sign*19,h/2); ctx.lineTo(x+sign*9,h/2+10);
    }
    ctx.stroke();
  }
  input.oninput = draw;
  function move(event) {
    const box = canvas.getBoundingClientRect();
    input.value = String(Math.round((event.clientX-box.left)*100/box.width));
    draw();
  }
  canvas.onpointerdown = event => { canvas.setPointerCapture(event.pointerId); move(event); };
  canvas.onpointermove = event => { if (canvas.hasPointerCapture(event.pointerId)) move(event); };
  Promise.all([left.decode(),right.decode()]).then(draw).catch(() => {
    if (canvas.isConnected) canvas.replaceWith('无法读取照片，请重新打开报告。');
  });
}
