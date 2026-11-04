export const questions = [
  { key: 'onset', label: '什么时候发现这处异常？', options: ['刚刚发现', '一个月以内', '已存在较长时间', '不清楚'] },
  { key: 'change', label: '异常有没有扩大或出现新变化？', options: ['有明显变化', '暂未发现变化', '没有持续观察'] },
  { key: 'event', label: '近期是否经历过特殊情况？', options: ['暴雨或积水', '地震或明显震动', '加层或附近施工', '没有或不清楚'] },
  { key: 'location', label: '异常主要位于哪里？', options: ['梁柱或承重部位', '墙面或门窗周边', '屋面或楼板', '不确定'] }
];

export function validateInspection(body) {
  if (!body || typeof body !== 'object') throw new Error('检查内容不能为空');
  if (!body.house || typeof body.house.name !== 'string' || !body.house.name.trim()) throw new Error('请先选择房屋');
  if (typeof body.description !== 'string' || body.description.trim().length < 8 || body.description.length > 3000) throw new Error('请用 8–3000 个字描述现场情况');
  if (!Array.isArray(body.photos) || body.photos.length < 1 || body.photos.length > 4) throw new Error('请上传 1–4 张现场照片');
  for (const photo of body.photos) {
    if (typeof photo !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo) || photo.length > 2200000) throw new Error('照片格式不支持或体积过大，请重新选择');
  }
  if (!body.answers || questions.some(q => !q.options.includes(body.answers[q.key]))) throw new Error('请完成全部补充问题');
  return body;
}

export function makeReport(input, aiResult = null) {
  const attention = input.answers.change === '有明显变化' || input.answers.location === '梁柱或承重部位';
  return {
    id: crypto.randomUUID(), createdAt: new Date().toISOString(), houseId: input.house.id,
    house: input.house, description: input.description, answers: input.answers,
    mode: aiResult ? 'live' : 'demo',
    priority: attention ? '优先安排专业复核' : '补充观察资料',
    priorityBasis: attention ? '根据你填写的“明显变化”或“梁柱及承重部位”信息触发，不代表房屋安全等级。' : '现有资料不足以确定房屋结构安全，需要补充记录和必要的现场检查。',
    summary: aiResult?.summary || '演示报告已根据填写的信息生成。当前未使用视觉模型分析照片，以下内容仅展示记录与后续处理流程。',
    observations: aiResult?.observations || ['已记录用户描述：' + input.description, '已记录 ' + input.photos.length + ' 张现场照片；演示模式不识别照片内容。'],
    uncertainties: aiResult?.uncertainties || ['照片无法揭示内部构造、材料强度和基础状态。', '尚无现场测量及专业检测资料，不能判断承载能力或是否适宜居住。'],
    suggestions: aiResult?.suggestions || ['在能够安全拍摄的前提下，补充所在构件的全景与近景，保留拍摄日期。', '向有资质的专业人员提供房屋档案和异常变化记录，安排进一步检查。'],
    disclaimer: '本报告是信息记录与辅助观察，不是房屋安全鉴定、居住许可或施工加固方案。若出现突发明显变形、持续异响等紧急情况，请优先远离危险区域并联系当地应急或专业人员。'
  };
}

export function parseModelReport(content) {
  const data = JSON.parse(content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  if (typeof data.summary !== 'string' || data.summary.length > 2000) throw new Error('AI 返回的报告格式不完整');
  for (const key of ['observations', 'uncertainties', 'suggestions']) {
    if (!Array.isArray(data[key]) || !data[key].length || data[key].length > 10 || data[key].some(x => typeof x !== 'string' || x.length > 1500)) throw new Error('AI 返回的报告格式不完整');
  }
  return data;
}
