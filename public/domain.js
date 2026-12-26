export const questions = [
  { key: 'onset', label: '什么时候发现的？', options: ['刚刚发现', '一个月以内', '已存在较长时间', '不清楚'] },
  { key: 'change', label: '和之前相比有变化吗？', options: ['有明显变化', '暂未发现变化', '没有持续观察'] },
  { key: 'event', label: '近期经历过什么情况？', options: ['暴雨或积水', '地震或明显震动', '加层或附近施工', '没有或不清楚'] },
  { key: 'location', label: '主要出现在哪里？', options: ['梁柱或承重部位', '墙面或门窗周边', '屋面或楼板', '不确定'] }
];
export const concerns = {
  裂纹: ['裂纹是什么样的？', ['斜向或阶梯状', '水平或竖直', '网状或多方向', '看不清'],
    '整理同一处的远景和近景，注明拍摄日期与方向。不要根据照片估算裂缝宽度。'],
  渗水: ['哪种情况更接近现场？', ['雨后出现', '持续潮湿', '只有旧水印', '不清楚'],
    '记录水印与降雨、用水时间的关系，向专业人员说明是否靠近电气设施。不要触碰受潮电器。'],
  剥落: ['表面出现了什么？', ['起皮或鼓包', '碎块脱落', '露出钢筋', '不清楚'],
    '避开可能有落物的区域，告知专业人员剥落位置和是否能看到钢筋，不要自行敲击。'],
  变形: ['观察到了哪种变化？', ['局部弯曲', '门窗卡住', '地面不平', '其他或不清楚'],
    '请专业人员现场核查变形及相关部位。不要靠近测量或自行支撑。'],
  其他: ['现场还有哪些迹象？', ['颜色变化', '使用不便', '其他迹象', '不清楚'],
    '整理异常位置、发现时间和已知事件，交给专业人员核查。']
};
export const structures = ['砖混结构', '钢筋混凝土结构', '砖木结构', '钢结构', '土木结构', '其他结构', '不确定'];
export const warning = '若房屋突然变形、明显倾斜、持续发出异常声响或有落物，请立即撤离，远离危险区域，联系当地应急救援和房屋安全管理部门。不要为拍照返回。';
export const disclaimer = '本记录仅辅助观察，不是房屋安全鉴定，不能判断是否适宜居住、承载能力或提供加固方案。';
export const emergency = ['未发现这些情况', '无法确认，使用已有资料', '正在发生'];
export const qualityLabels = {
  small: '选区太小，建议换一张更清晰的近景',
  dark: '光线偏暗，细节难以看清',
  bright: '高光过强，部分细节丢失',
  flat: '纹理不足或失焦，难以有效分析',
  ok: '已检查画面亮度和细节',
  error: '照片无法读取，请更换文件'
};
export const outcomeLabels = {
  signal: '选区有疑似裂纹的线状纹理',
  unclear: '选区未见明确线状信号，仍可能漏检',
  skip: '仅作现场记录',
  quality: '画面信息不足，未运行纹理识别',
  unavailable: '本次未能加载模型，仅保留照片'
};

export function ensure(value, message) {
  if (!value) throw new Error(message);
}
export function short(value, max, min = 0, message = '请检查文字长度') {
  ensure(typeof value === 'string' && value.trim().length >= min && value.length <= max, message);
  return value.trim();
}
export function uuid(value) {
  ensure(typeof value === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value), '记录编号无效');
  return value;
}
export function stamp(value) {
  ensure(typeof value === 'string' && value.length <= 32 && Number.isFinite(Date.parse(value)), '记录时间无效');
  return new Date(value).toISOString();
}
export function localDay(d = new Date()) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export function day(value) {
  ensure(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value), '日期无效');
  return value;
}
export function choice(value, options) {
  ensure(options.includes(value), '请完成所有选项');
  return value;
}
export function houseRecord(input) {
  ensure(input && (input.year === null || Number.isInteger(input.year) &&
    input.year >= 1800 && input.year <= new Date().getFullYear() + 1), '请检查建成年份');
  ensure(input.floors === null || (Number.isInteger(input.floors) && input.floors >= 1 && input.floors <= 100), '请填写正确的地上层数');
  return {
    id: uuid(input.id), createdAt: stamp(input.createdAt),
    name: short(input.name, 50, 1, '请填写房屋名称'), region: short(input.region, 100),
    year: input.year, floors: input.floors, structure: choice(input.structure, structures)
  };
}

export function houseDetails(h) {
  return [h.region, h.year && h.year + ' 年建', h.floors && h.floors + ' 层', h.structure !== '不确定' && h.structure].filter(Boolean);
}

export function checkAnswers(value, concern = null) {
  ensure(value && typeof value === 'object', '请补充现场信息');
  const entries = questions.map(q => [q.key, choice(value[q.key], q.options)]);
  if (concern) {
    ensure(Object.hasOwn(concerns, concern), '请选择现场现象');
    entries.push(['detail', choice(value.detail, concerns[concern][1])],
      ['urgency', choice(value.urgency, emergency.slice(0, 2))]);
  }
  return Object.fromEntries(entries);
}

export function photoNotes(notes, count) {
  ensure(Array.isArray(notes) && notes.length === count, '照片与观察记录不匹配');
  return notes.map(note => {
    const kind = choice(note?.kind, ['context', 'concrete']);
    const quality = choice(note.quality, Object.keys(qualityLabels));
    const box = note.box;
    ensure(box && ['x', 'y', 'w', 'h'].every(k => Number.isFinite(box[k]) && box[k] >= 0 && box[k] <= 1)
      && box.w > 0 && box.h > 0 && box.x + box.w <= 1.000001 && box.y + box.h <= 1.000001, '照片选区无效');
    const outcome = choice(note.outcome, kind === 'context' ? ['skip'] :
      quality === 'ok' ? ['signal', 'unclear', 'unavailable'] : ['quality']);
    return { kind, quality, outcome, box: { x: box.x, y: box.y, w: box.w, h: box.h } };
  });
}

export function priorityFor(answers, concern) {
  const reasons = [];
  if (answers.change === '有明显变化') reasons.push('有明显变化');
  if (answers.location === '梁柱或承重部位') reasons.push('涉及梁柱或承重部位');
  if (answers.event === '地震或明显震动') reasons.push('经历地震或明显震动');
  if (answers.urgency === emergency[1]) reasons.push('现场状况无法确认');
  if (concern === '变形') reasons.push('观察到变形');
  if (['露出钢筋', '碎块脱落'].includes(answers.detail)) reasons.push(answers.detail);
  return reasons.length ? {
    priority: '优先安排专业复核',
    priorityBasis: '根据你填写的“' + reasons.join('、') + '”提示，不代表房屋安全等级。'
  } : {
    priority: '补充观察资料',
    priorityBasis: '仅凭照片和描述无法排除隐患。若有疑问，请联系有资质的专业人员现场核查。'
  };
}

export function observationScope(concern) {
  return '本机 AI 仅观察混凝土裂纹纹理，无法判断' + (concern === '其他' ? '其他现象' : concern + '情况') + '。';
}

export function makeLocalReport(draft, house, notes) {
  const answers = checkAnswers(draft.answers, draft.concern);
  const checked = photoNotes(notes, draft.photos.length);
  const modelCount = checked.filter(p => ['signal', 'unclear'].includes(p.outcome)).length;
  const promptCount = checked.filter(p => p.outcome === 'signal').length;
  const priority = priorityFor(answers, draft.concern);
  const cracks = draft.concern === '裂纹';
  const summary = (modelCount ?
    '本机模型分析了 ' + modelCount + ' 处混凝土选区。' +
    (promptCount ? '其中 ' + promptCount + ' 处有疑似裂纹的线状纹理，需要人工核对。' : '没有明确线状信号，细小或被遮挡的裂纹仍可能漏检。') :
    '已整理现场信息和 ' + checked.length + ' 张照片。' + (cracks ? '本次未运行裂纹识别，' : '') + '照片仅作现场记录。') +
    (!cracks && modelCount ? observationScope(draft.concern) : '');
  const suggestions = [concerns[draft.concern][2]];
  if (checked.some(p => p.quality !== 'ok')) suggestions.push('部分照片细节不足。仅在环境安全时补充清晰照片，也可请专业人员记录。');
  if (!checked.some(p => p.kind === 'context')) suggestions.push('可补充一张能看清周围构件的全景，帮助确认位置。');
  if (answers.change === '有明显变化') suggestions.push('把之前的记录一同交给专业人员，说明变化发生的时间。');
  suggestions.push('联系有资质的专业人员现场复核，保存反馈。');
  if (priority.priority === '优先安排专业复核') suggestions.unshift(suggestions.pop());
  return {
    id: crypto.randomUUID(), createdAt: new Date().toISOString(), houseId: house.id, house: houseRecord(house),
    description: short(draft.description, 1500, 1, '请描述现场情况'), answers, concern: draft.concern,
    spot: short(draft.spot, 50, 1, '请填写具体位置'), observedAt: day(draft.observedAt),
    mode: modelCount ? 'local' : 'record', model: modelCount ? 'concrete-1' : null, notes: checked,
    ...priority, summary, suggestions, observations: checked.map((p, i) => '照片 ' + (i+1) + ' · ' + outcomeLabels[p.outcome]),
    uncertainties: [cracks || modelCount ? '本机模型仅适用于裸露混凝土的清晰近景。接缝、阴影和划痕可能被误认，细微裂纹可能漏掉。' :
      '照片和问答仅记录当时看到的现象，无法确认实际影响范围。',
      cracks ? '无法从照片确认内部构造、材料强度、裂缝宽度及成因。' : '无法从照片确认内部构造、材料强度及成因。'],
    disclaimer, photos: draft.photos,
    followUp: { due: draft.due ? day(draft.due) : '', done: false, note: '' }
  };
}
