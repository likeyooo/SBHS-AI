import { minEdge, square } from './vision/analyze.js';
import { analyze, drawBox } from './photo.js';
import { outcomeLabels, qualityLabels } from './domain.js';
import { $, $$, btn, esc, source } from './ui.js';
import { cancel, cropForm } from './forms.js';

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
  const buttons = $('#crop-buttons', dialog);
  const hint = $('#crop-note', dialog);
  function update() {
    const value = Number(control.value);
    const active = kind === 'concrete';
    canvas.tabIndex = active ? 0 : -1;
    canvas.setAttribute('aria-label',active ? '点按图像或用方向键移动观察区域' : '现场照片预览');
    $('#crop-controls').hidden = !active;
    $('#scale-label').value = value.toFixed(2).replace(/\.?0+$/, '') + '×';
    $('#result').hidden = true;
    $('.error',dialog).textContent = '';
    result = null;
    const area = square(width, height, x, y, value);
    const small = active && Math.round(area.w * width) < minEdge;
    hint.textContent = small ? (Math.min(width,height) >= minEdge ? '选区太小，请调低放大倍数或重置选区。' : '照片尺寸太小，请换一张更大的近景。') :
      active ? '' : '仅保存现场照片，不运行裂纹识别。';
    const label = quick ? '运行本机 AI' : active && !small ? '分析并保存' : '仅保存照片';
    const purpose = quick || (active && !small) ? 'scan' : 'check';
    if (buttons.dataset.purpose !== purpose || buttons.querySelector('[data-action="quick-start"], [data-action="example"]')) {
      buttons.innerHTML = cancel + btn(label,'use-crop',purpose,'primary');
      buttons.dataset.purpose = purpose;
    }
    const confirm = $('[data-action="use-crop"]',buttons);
    confirm.disabled = quick && small;
    if (hint.textContent) confirm.setAttribute('aria-describedby','crop-note');
    else confirm.removeAttribute('aria-describedby');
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
  $('[data-action="reset-crop"]',dialog).onclick = () => {
    x = y = .5;
    control.value = '1';
    update();
  };
  function position(event) {
    if (kind !== 'concrete' || processing) return;
    const bounds = canvas.getBoundingClientRect();
    x = (event.clientX - bounds.left) / bounds.width;
    y = (event.clientY - bounds.top) / bounds.height;
    update();
  }
  canvas.addEventListener('click', position);
  canvas.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button === 0 && kind === 'concrete' && !processing) {
      canvas.setPointerCapture(event.pointerId);
      position(event);
    }
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerType === 'mouse' && canvas.hasPointerCapture(event.pointerId)) position(event);
  });
  canvas.onkeydown = event => {
    if (processing || kind !== 'concrete' || !event.key.startsWith('Arrow')) return;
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
      dialog.setAttribute('aria-busy', String(busy));
      for (const item of $$('input,button', dialog)) item.disabled = busy;
    }
    try {
      lock(true);
      if (action === 'use-crop') {
        status.hidden = false;
        status.textContent = buttons.dataset.purpose === 'scan' ? '正在本机分析…' : '正在保存照片…';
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
          // The result can push both actions below the dialog on short phone screens.
          dialog.scrollTop = dialog.scrollHeight;
          $('.primary',buttons).focus({preventScroll:true});
          return;
        }
      }
      await complete(url, result);
    } catch (e) {
      if (canvas.isConnected) {
        status.hidden = true;
        $('.error',dialog).textContent = e.message;
      }
    } finally { if (canvas.isConnected) lock(false); }
  };
}
