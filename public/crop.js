import { square } from './vision/analyze.js';
import { analyze, drawBox } from './photo.js';
import { outcomeLabels, qualityLabels } from './domain.js';
import { $, $$, btn, esc, source } from './ui.js';
import { cropForm } from './forms.js';

export async function openCrop({ url, old, quick, sample, modal, complete }) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const { naturalWidth: width, naturalHeight: height } = image;
  const item = old || { kind: quick ? 'concrete' : 'context', box: square(width, height) };
  const dialog = modal(cropForm(item, quick), 'photo-dialog');
  const canvas = $('#region', dialog), control = $('#scale', dialog);
  let x = item.box.x + item.box.w / 2, y = item.box.y + item.box.h / 2;
  const scale = Math.min(width, height) / (item.box.w * width);
  control.value = scale.toFixed(2);
  let kind = item.kind, result = null, processing = false;
  const originalButtons = $('#crop-buttons').innerHTML;
  function update() {
    const value = Number(control.value);
    const active = kind === 'concrete';
    canvas.tabIndex = active ? 0 : -1;
    $('#crop-controls').hidden = !active;
    $('#scale-label').value = value.toFixed(2).replace(/\.?0+$/, '') + '×';
    $('#result').hidden = true;
    $('#crop-buttons').innerHTML = originalButtons;
    result = null;
    const area = square(width, height, x, y, value);
    x = area.x + area.w / 2;
    y = area.y + area.h / 2;
    if (active) drawBox(canvas, image, area);
    else {
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(image,0,0);
    }
  }
  update();
  control.oninput = update;
  for (const input of $$('[name=kind]', dialog)) {
    input.onchange = () => {
      kind = input.value === '全景或其他' ? 'context' : 'concrete';
      update();
    };
  }
  canvas.addEventListener('pointerdown', event => {
    if (kind !== 'concrete' || processing) return;
    const bounds = canvas.getBoundingClientRect();
    x = (event.clientX - bounds.left) / bounds.width;
    y = (event.clientY - bounds.top) / bounds.height;
    update();
  });
  canvas.onkeydown = event => {
    if (processing || !event.key.startsWith('Arrow')) return;
    event.preventDefault();
    x += event.key === 'ArrowLeft' ? -.03 : event.key === 'ArrowRight' ? .03 : 0;
    y += event.key === 'ArrowUp' ? -.03 : event.key === 'ArrowDown' ? .03 : 0;
    update();
  };
  $('#crop-buttons').onclick = async event => {
    const action = event.target.closest('button')?.dataset.action;
    if (processing || !['use-crop','quick-start'].includes(action)) return;
    const status = $('#result', dialog);
    function lock(busy) {
      processing = busy;
      for (const item of $$('input,button', dialog)) item.disabled = busy;
    }
    try {
      lock(true);
      if (action === 'use-crop') {
        status.hidden = false;
        status.textContent = '正在本机分析…';
        result = await analyze(url, kind, square(width, height, x, y, Number(control.value)));
        if (!dialog.open || !canvas.isConnected) return;
        if (quick) {
          const message = result.quality === 'ok' ? outcomeLabels[result.outcome] : qualityLabels[result.quality];
          status.innerHTML = `<strong>${esc(message)}</strong><br>${result.outcome === 'signal' ?
            '接缝和阴影也可能形成类似纹理，请人工核对。' :
            result.outcome === 'unclear' ? '无法排除细小、被遮挡或对比度不足的裂纹。' : '本次未完成识别。'}此结果不能判断房屋安全。`;
          if (sample) status.insertAdjacentHTML('beforeend', source);
          $('#crop-buttons').innerHTML = btn('关闭','close','','plain') +
            (sample ? btn('查看示例报告','example','report','primary') : btn('带入检查','quick-start','camera','primary'));
          status.scrollIntoView({ block: 'nearest' });
          return;
        }
      }
      await complete(url, result);
    } catch (e) {
      if (canvas.isConnected) $('.error',dialog).textContent = e.message;
    } finally { if (canvas.isConnected) lock(false); }
  };
}
