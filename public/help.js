import { actions, btn, esc, head, icon, link, warningBox } from './ui.js';
import { dialogTitle, submit, error } from './forms.js';

export function settingsPage(user, state, config) {
  return head('数据与账号', user ? '当前使用本机服务上的个人账号。' : '当前使用本机工作空间，无需账号和密钥。') +
  `<section class="surface settings">
    <div><h2>${user ? esc(user.name) : '本机工作空间'}</h2>
      <p>${user ? '资料保存在当前服务的数据库中。退出后将返回这个浏览器的本机档案。' :
        '照片、草稿、档案和报告仅保存在此浏览器的当前网址下。清除网站数据或更换设备会丢失记录。'}</p>
      ${user ? `<p class="hint">账号空间已用 ${(state.used/1048576).toFixed(2)} MB，共 ${Math.round(state.limit/1048576)} MB。</p>` : ''}
      ${user ? actions(btn('刷新记录','refresh','history'),btn('修改密码','password','edit'),btn('退出账号','logout')) :
        config.accounts ? actions(btn('登录','login','profile','primary'), config.signup ? btn('注册账号','signup') : '') : ''}
      ${!user && config.accounts ? '<p class="hint">登录会打开独立空间，不会自动上传本机资料。本地预览期间，账号只在这台电脑的服务上可用。</p>' : ''}
    </div>
    <div><h2>备份与恢复</h2><p>当前有 ${state.houses.length} 栋房屋和 ${state.reports.length} 份报告。备份包含照片和已保存的档案，不包含草稿或密码。JSON 文件未加密，请妥善保管。</p>
      ${actions(state.houses.length ? btn('导出完整备份','export-all','export') : '', `<label class="btn outline file">${icon('folder',18)}从备份导入<input id="import" type="file" accept=".json,application/json"></label>`)}
      <p class="hint">${state.houses.length ? '可分批导入。' : '建档后可导出备份。'}导入前可以核对数量，遇到重复报告或房屋信息冲突会停止导入。</p>
      <p class="error" id="backup-error" role="alert"></p>
    </div>
    <div><h2>照片分析与离线使用</h2><p id="cache-status"></p><p>混凝土纹理模型在浏览器中运行，无需 API 密钥。${config.configured && user ? '另可在检查提交前，自愿启用外部模型。' : '不会调用外部 AI 服务。'}</p>
      ${link('使用说明与隐私','guide','book')}</div>
    ${user ? `<div><h2>删除账号</h2><p>将永久删除账号、房屋档案及照片，请先备份需要保留的资料。</p>${btn('删除账号','delete-account','trash','danger-link')}</div>` : ''}
  </section>`;
}

export function guidePage() {
  return head('使用说明与隐私','SBHS-AI · Self-Built House Safety Assessment AI') +
    `<article class="surface settings prose">
      <section><h2>先确认自己处在安全位置</h2>${warningBox}
      <p>页面里的复核优先级由你填写的变化、部位、事件和现场情况触发。无论结果如何，有疑问请联系有资质的专业机构进行现场复核。</p>
      <a href="https://app.www.gov.cn/govdata/gov/202205/27/485430/article.html" target="_blank" rel="noopener noreferrer">全国自建房安全专项整治工作方案</a></section>
      <section><h2>怎样用照片记录变化</h2><ol>
        <li>选择房屋，为位置取一个容易重复使用的名称，例如“一层客厅东墙”。</li>
        <li>已有安全拍摄的全景和近景时，一起添加。画面避开人脸、门牌和证件。无需靠近疑似危险处补拍。</li>
        <li>裸露混凝土近景可以点选分析区域。确认框内是目标表面，放大到可辨认纹理的程度。其他材质或全景只做记录。</li>
        <li>核对现场描述和照片，完成问答并保存报告。可设置跟进日期，回到工作台查看提醒，处理后在报告中标记已跟进。</li>
        <li>下次在报告中点“复查此处”，可查看上次的描述和照片。请按本次情况重新填写问答。复查同一位置和现象时，可以选择同时完成上次跟进。保存后可对照两次记录。角度、距离和光照会影响结果。</li>
      </ol>${link('开始检查','inspect','camera','outline')}</section>
      <section><h2>本机 AI 的能力和局限</h2>
        <p>本机模型 concrete-1 只能提示混凝土近景上的疑似裂纹纹理。它不能判断图片是不是房屋，不能定位裂缝、测量尺寸、判断成因或鉴定房屋是否安全。</p>
        <p>在 SDNET2018 留出的墙面切片中，模型提示了 766 张标注裂纹中的 501 张，也在 3,008 张未标注裂纹的切片中误报了 177 张。测试针对标准切片，不代表用户手机实拍的效果。</p>
        <p>使用 <a href="https://data.mendeley.com/datasets/5y9wdsg2zt/2" target="_blank" rel="noopener noreferrer">Özgenel (2019)</a> 和
        <a href="https://digitalcommons.usu.edu/all_datasets/48/" target="_blank" rel="noopener noreferrer">Maguire 等 (2018)</a> 的混凝土照片训练，分组参考
        <a href="https://www.kaggle.com/datasets/rajandasguptaml/surface-crack-detection-patch-groups-and-folds" target="_blank" rel="noopener noreferrer">Rajan Das Gupta (2026)</a>。
        数据采用 <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a> 许可。</p></section>
      <section><h2>资料放在哪里</h2><p>网页与模型可在首次使用后保存在浏览器的离线缓存中。缓存不包含私人照片或账号接口内容。请在“数据与账号”确认离线状态，重要资料另存备份。</p>
        <p>快速观察在浏览器内完成，关闭后不归档。本机工作空间使用浏览器数据库，添加照片后会在本机压缩、重新编码。草稿独立保存，提交或放弃后清除。共用设备上的其他使用者可能看到本机资料。</p>
        <p>个人账号仅在你选择后使用。保存的资料会发送给当前站点的服务，账号之间独立。账号草稿不落盘。密码使用加盐摘要保存，恢复码请单独保管。服务管理员可访问数据库文件。备份文件由持有人自行管理。</p>
        <p>外部模型默认关闭。仅在站点配置、登录并单次勾选同意时才向该服务转发照片。请在使用前确认服务商的数据政策。</p>
        <p>可以单独删除报告。删除房屋会一并删除所属报告、照片和草稿。删除账号不影响浏览器中的本机资料，已下载的备份需自行清理。</p>
        ${link('管理数据','settings','folder','outline')}</section>
    </article>`;
}

export function authForm(type) {
  const title = { login:'登录账号', signup:'注册账号', password:'修改密码', recover:'使用恢复码', 'delete-account':'永久删除账号' }[type];
  const locked = ['password','delete-account'].includes(type);
  const isNew = ['signup','password','recover'].includes(type);
  return dialogTitle(title) + `<form class="stack" id="auth" data-type="${type}">
    <p>${type==='delete-account' ? '本操作不可撤销。请输入当前账号密码以确认删除全部账号资料。' :
      type==='recover' ? '输入注册时保存的恢复码。成功后原有会话将退出，恢复码也会更新。' : type==='password' ?
        '成功后其他设备将退出，恢复码也会更新。' : '账号空间和本机档案独立。登录时不会上传本机照片。'}</p>
    ${locked ? '' : `<label>用户名<input name="name" autocomplete="username" minlength="3" maxlength="32" required pattern="[a-zA-Z0-9_]{3,32}" placeholder="3–32 位英文字母、数字或下划线"></label>`}
    ${type==='recover' ? '<label>恢复码<input required name="recovery" maxlength="100" autocomplete="off"></label>' : ''}
    ${type==='password' ? '<label>当前密码<input required name="current" type="password" autocomplete="current-password" maxlength="128"></label>' : ''}
    <label>${isNew?'设置新密码':'密码'}<input type="password" name="password" required maxlength="128" minlength="${isNew ? 12 : 1}" placeholder="${isNew ? '至少 12 个字符' : '输入密码'}" autocomplete="${isNew?'new':'current'}-password"></label>
    ${isNew ? '<label>再次输入密码<input type="password" required name="repeat" maxlength="128" autocomplete="new-password"></label>' : ''}
    ${error}
    ${actions(type==='login'?btn('使用恢复码','recover','','plain'):'',submit(title))}
    </form>`;
}
