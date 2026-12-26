import { disclaimer, questions, concerns, warning, outcomeLabels, qualityLabels } from './domain.js';
import { reportDay } from './archive.js';

const encode = value => new TextEncoder().encode(value);
const width = 1240, height = 1754, margin = 88, end = height - 132;
const usable = width - margin * 2;
const colors = { ink:'#172f28', muted:'#4f645a', green:'#124d3c', line:'#d2ddd4', pale:'#edf3ed', rust:'#82401e' };

function actualText(value) {
  let s = 'FEFF';
  for (let i = 0; i < value.length; i++) s += value.charCodeAt(i).toString(16).padStart(4, '0');
  return s;
}

// A fixed A4 canvas preserves Chinese glyphs and photo layout across readers, with
// replacement text on invisible line runs for readers supporting PDF ActualText.
export function assemble(pages) {
  const buffers = [], offsets = [0];
  let length = 0;
  function add(part) {
    const bytes = typeof part === 'string' ? encode(part) : part;
    buffers.push(bytes);
    length += bytes.length;
  }
  function object(number, body, stream) {
    offsets.push(length);
    add(number + ' 0 obj\n<< ' + body);
    if (stream) {
      add(' /Length ' + stream.length + ' >>\nstream\n');
      add(stream);
      add('\nendstream');
    } else add(' >>');
    add('\nendobj\n');
  }
  add('%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n');
  object(1,'/Type /Catalog /Pages 2 0 R /Lang (zh-CN)');
  object(2,'/Type /Pages /Count ' + pages.length + ' /Kids [' +
    pages.map((_,i) => (4 + i * 3) + ' 0 R').join(' ') + ']');
  object(3,'/Type /Font /Subtype /Type1 /BaseFont /Helvetica');
  pages.forEach(({image, lines}, i) => {
    const id = 4 + i*3;
    object(id,`/Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources <<
      /Font << /F 3 0 R >> /XObject << /PageImage ${id+1} 0 R >> >> /Contents ${id+2} 0 R`);
    object(id+1,`/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,image);
    const records = lines.map(([text,x,y,size,run]) => {
      const pt = size * 595.28 / width;
      const scale = Math.max(.1,run / (.556 * size * Math.max(1,text.length)));
      const px = (x * 595.28 / width).toFixed(3), py = (841.89 - y * 841.89 / height).toFixed(3);
      return `/Span << /ActualText <${actualText(text)}> >> BDC
BT /F ${pt.toFixed(2)} Tf 3 Tr ${scale.toFixed(3)} 0 0 1 ${px} ${py} Tm (${'x'.repeat(text.length)}) Tj ET
EMC`;
    });
    object(id+2,'',encode('q 595.28 0 0 841.89 0 0 cm /PageImage Do Q\n' + records.join('\n') + '\n'));
  });
  const start = length;
  add(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) add(String(offset).padStart(10,'0') + ' 00000 n \n');
  add(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(buffers, { type:'application/pdf' });
}

export async function renderPDF(report, sample = false) {
  const pages = [];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', {alpha:false});
  let y, lines;
  const f = (size,bold = false) => {
    ctx.font = (bold ? '600 ' : '400 ') + size + 'px "Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
  };
  function paint(text, x, baseline, size, color = colors.ink, bold = false) {
    f(size,bold);
    ctx.fillStyle=color;
    ctx.fillText(text,x,baseline);
    lines.push([text,x,baseline,size,ctx.measureText(text).width]);
  }
  function rule(top) {
    ctx.fillStyle = colors.line;
    ctx.fillRect(margin,top,usable,2);
  }
  function finish() {
    rule(height-100);
    paint('辅助观察记录，不能替代专业房屋安全鉴定',margin,height-52,21,colors.muted);
    paint(('0' + (pages.length+1)).slice(-2),width-margin-34,height-52,22,colors.green,true);
    const bytes = atob(canvas.toDataURL('image/jpeg',.92).split(',')[1]);
    pages.push({ image:Uint8Array.from(bytes, s=>s.charCodeAt(0)), lines });
  }
  function page() {
    if (lines) finish();
    if (pages.length >= 40) throw new Error('内容过长，请使用浏览器打印');
    lines = [];
    ctx.fillStyle='#ffffff';
    ctx.fillRect(0,0,width,height);
    paint('SBHS-AI   /   ' + (sample ? '示例报告' : '自建房现场观察报告'),margin,87,26,colors.green,true);
    paint(reportDay(report) + '   ·   ' + report.id.slice(0,8).toUpperCase(),width-margin-315,87,23,colors.muted);
    rule(116);
    y = 170;
  }
  function need(n) { if (y+n>end) page(); }
  function paragraph(value,{size=25,color=colors.ink,bold=false,x=margin,max=usable,gap=16} = {}) {
    const step = Math.round(size*1.64);
    f(size,bold);
    for (const line of String(value).split(/\r?\n/)) {
      let piece = '';
      for (const char of line) {
        if (piece && ctx.measureText(piece+char).width > max) {
          need(step); paint(piece,x,y,size,color,bold); y+=step; piece='';
        }
        piece+=char;
      }
      need(step);
      if (piece) paint(piece,x,y,size,color,bold);
      y+=step;
    }
    y+=gap;
  }
  function heading(value) {
    need(125); y+=16;
    paint(value,margin,y,30,colors.green,true);
    y+=54;
  }
  page();
  paragraph(report.spot || report.house.name,{size:42,bold:true,gap:0});
  const h = report.house;
  paragraph([h.name,h.region,h.year ? h.year+' 年建' : '',h.floors+' 层',h.structure].filter(Boolean).join('  ·  '),
    {size:23,color:colors.muted,gap:12});
  const type = {local:'本机 AI 观察',live:'外部模型观察',demo:'旧版演示，未分析照片',record:'现场记录'};
  paragraph(type[report.mode] + '   /   ' + report.priority,{size:28,bold:true,color:colors.green,gap:0});
  paragraph(report.priorityBasis);
  paragraph(report.summary);
  if (report.mode==='live') report.observations.forEach(line=>paragraph(line,{size:23}));
  heading('现场记录' + (report.concern ? '  ·  ' + report.concern : ''));
  paragraph(report.description);
  const qa = [...questions];
  if (report.concern) qa.unshift({key:'detail',label:concerns[report.concern][0]});
  if (report.answers.urgency) qa.unshift({key:'urgency',label:'紧急迹象'});
  for (const q of qa) {
    paragraph(q.label + '    ' + report.answers[q.key], {size:23,gap:6,color:colors.muted});
  }
  heading('后续建议');
  report.suggestions.forEach((v,i) => paragraph((i+1) + '.  ' + v,{gap:8}));
  const follow = report.followUp;
  if (follow?.due || follow?.note || follow?.done) {
    heading('跟进记录');
    paragraph((follow.due || '日期未定') + (follow.done ? '  ·  已跟进' : '  ·  待跟进'));
    if (follow.note) paragraph(follow.note);
  }
  heading('观察局限');
  for (const v of report.uncertainties) paragraph(v,{size:23,color:colors.muted,gap:4});
  paragraph(disclaimer,{size:23,color:colors.muted,gap:10});
  paragraph(warning,{size:23,color:colors.rust});
  page();
  for (let i=0; i<report.photos.length; i++) {
    const note = report.notes?.[i];
    if (i && i%2===0) page();
    const image = new Image();
    image.src = report.photos[i];
    await image.decode();
    const title = '照片 ' + (i+1) + '  /  ' + report.photos.length +
      (note ? (note.kind==='concrete'?'    混凝土近景':'    全景或其他') : '');
    paint(title,margin,y,26,colors.green,true);
    y+=26;
    const w = usable, h = report.photos.length - i === 1 && i%2===0 ? 850 : 490;
    ctx.fillStyle=colors.pale;
    ctx.fillRect(margin,y,w,h);
    const ratio = Math.min(w/image.naturalWidth,h/image.naturalHeight);
    const dw = image.naturalWidth*ratio, dh = image.naturalHeight*ratio;
    const left = margin+(w-dw)/2, top = y+(h-dh)/2;
    ctx.drawImage(image,left,top,dw,dh);
    if (note?.kind === 'concrete') {
      const b = note.box;
      ctx.lineWidth=4;
      ctx.strokeStyle='#ffef99';
      ctx.strokeRect(left+b.x*dw+2,top+b.y*dh+2,b.w*dw-4,b.h*dh-4);
    }
    y+=h+44;
    if (note) {
      paragraph((note.kind==='concrete' ? '黄框为用户选区。' : '') +
        (note.quality==='ok'?outcomeLabels[note.outcome]:qualityLabels[note.quality]),{size:22,color:colors.muted,gap:12});
    }
    y+=36;
  }
  if (sample) {
    paragraph('样片来自 Çağlar Fırat Özgenel (2019), Positive/00002.jpg。房屋及问答均为示例。',{size:22,gap:4});
    paragraph('CC BY 4.0   ·   doi.org/10.17632/5y9wdsg2zt.2',{size:22,color:colors.muted});
  }
  finish();
  return assemble(pages);
}
