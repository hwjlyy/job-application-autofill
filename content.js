/*
* Job Application Autofill - content script
* Injected on demand (activeTab + scripting) only when the user clicks
* "一键填表". It never runs on its own, never submits a form and never
* touches captchas or password fields.
*/
(function () {
'use strict';

// Profile key -> label keywords (Chinese + English). Longer, more
// specific keywords score higher, so e.g. "电子邮箱" beats "地址".
var RULES = [
{ key: 'fullName', keywords: ['真实姓名', '申请人姓名', '姓名', 'full name', 'fullname', 'applicant name']},
{ key: 'gender', keywords: ['性别', 'gender', 'sex']},
{ key: 'birthDate', keywords: ['出生日期', '出生年月', '出生时间', '生日', 'date of birth', 'birth date', 'birthday']},
{ key: 'idNumber', keywords: ['身份证号码', '身份证号', '证件号码', '证件号', 'id number', 'identity card']},
{ key: 'politicalStatus', keywords: ['政治面貌', 'political status']},
{ key: 'phone', keywords: ['手机号码', '手机号', '联系电话', '移动电话', '电话号码', 'phone number', 'mobile', 'telephone', 'phone', 'tel']},
{ key: 'email', keywords: ['电子邮箱', '电子邮件', '邮箱地址', '邮箱', 'e-mail', 'email']},
{ key: 'wechat', keywords: ['微信号码', '微信号', '微信', 'wechat']},
{ key: 'currentCity', keywords: ['现居城市', '所在城市', '居住城市', '当前城市', '现居地', '居住地', 'current city', 'city']},
{ key: 'hometown', keywords: ['籍贯', '家乡', 'hometown', 'native place']},
{ key: 'address', keywords: ['通讯地址', '联系地址', '详细地址', '家庭住址', '住址', 'mailing address', 'address']},
{ key: 'school', keywords: ['毕业院校', '就读院校', '学校名称', '院校名称', '毕业学校', '院校', '学校', 'school name', 'university', 'college', 'school']},
{ key: 'major', keywords: ['专业名称', '所学专业', '就读专业', '专业', 'major']},
{ key: 'degree', keywords: ['最高学历', '学历层次', '学历', '学位', 'education level', 'degree']},
{ key: 'enrollmentDate', keywords: ['入学时间', '入学日期', 'enrollment date']},
{ key: 'graduationDate', keywords: ['预计毕业时间', '毕业时间', '毕业日期', '毕业年月', 'graduation date', 'graduation']},
{ key: 'gpa', keywords: ['平均绩点', '绩点', '平均成绩', 'gpa']},
{ key: 'classRank', keywords: ['成绩排名', '专业排名', '班级排名', 'class rank', 'ranking']},
{ key: 'englishLevel', keywords: ['英语水平', '外语水平', '英语等级', '四六级', 'cet-4', 'cet-6', 'cet', 'english level']},
{ key: 'skills', keywords: ['技能特长', '专业技能', '个人技能', '技能', 'skills']},
{ key: 'internshipExperience', keywords: ['实习经历', '实习经验', '工作经历', 'internship experience', 'work experience']},
{ key: 'projectExperience', keywords: ['项目经历', '项目经验', 'project experience']},
{ key: 'campusExperience', keywords: ['校园经历', '学生工作经历', '社团经历', 'campus experience']},
{ key: 'awards', keywords: ['获奖情况', '荣誉奖励', '获奖经历', '奖项', 'awards', 'honors']},
{ key: 'selfIntro', keywords: ['自我评价', '自我介绍', '个人简介', '个人评价', 'self introduction', 'about me']},
{ key: 'jobIntention', keywords: ['求职意向', '意向岗位', '应聘岗位', '申请职位', '意向职位', 'target position', 'desired position']},
{ key: 'expectedCity', keywords: ['期望工作城市', '期望工作地点', '意向城市', '期望城市', '工作地点', 'preferred city', 'work location']},
{ key: 'expectedSalary', keywords: ['期望薪资', '期望薪酬', '薪资要求', '薪酬要求', 'expected salary']},
{ key: 'availableDate', keywords: ['可到岗时间', '到岗时间', '可入职时间', 'available date']},
{ key: 'github', keywords: ['github']},
{ key: 'portfolio', keywords: ['个人主页', '作品集链接', '作品集', '个人网站', 'portfolio', 'personal website']}
];

// Fields that must never be filled with the applicant's own data.
var SKIP_PATTERNS = [
'紧急联系人', '其他联系人', '父母', '父亲', '母亲', '家长', '推荐人',
'导师', '验证码', '校验码', 'captcha', '密码', 'password',
'用户名', '登录账号', 'username', 'emergency contact', 'referee'
];

// Option synonyms for <select> / radio matching.
var SYNONYMS = {
'男': ['男', '男性', 'male', 'm'],
'女': ['女', '女性', 'female', 'f'],
'本科': ['本科', '学士', 'bachelor'],
'硕士': ['硕士', '研究生', 'master'],
'博士': ['博士', 'doctor', 'phd'],
'大专': ['大专', '专科', 'associate'],
'高中': ['高中', 'high school'],
'群众': ['群众'],
'共青团员': ['共青团员', '团员'],
'中共党员': ['中共党员', '党员'],
'中共预备党员': ['中共预备党员', '预备党员']
};

function normalize(text) {
return String(text || '')
.toLowerCase()
.replace(/[\s_\-：:，,。.;；*（）()\[\]'"`]+/g, '');
}

function shouldSkip(descriptor) {
var d = normalize(descriptor);
return SKIP_PATTERNS.some(function (p) { return d.indexOf(normalize(p))!== -1;});
}

// Returns the best-matching profile key for a field descriptor, or null.
function matchKey(descriptor) {
if (!descriptor || shouldSkip(descriptor)) return null;
var d = normalize(descriptor);
var best = null;
var bestScore = 0;
RULES.forEach(function (rule) {
rule.keywords.forEach(function (kw) {
var k = normalize(kw);
if (!k) return;
var score = 0;
if (d === k) score = 100 + k.length;
else if (d.indexOf(k)!== -1) score = 50 + k.length;
if (score > bestScore) {
bestScore = score;
best = rule.key;
}
});
});
return bestScore > 50? best: null;
}

function labelTextFor(el) {
var parts = [];
if (el.id) {
var byFor = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
if (byFor) parts.push(byFor.textContent);
}
var wrapping = el.closest? el.closest('label'): null;
if (wrapping) parts.push(wrapping.textContent);
var labelledBy = el.getAttribute && el.getAttribute('aria-labelledby');
if (labelledBy) {
labelledBy.split(/\s+/).forEach(function (id) {
var node = document.getElementById(id);
if (node) parts.push(node.textContent);
});
}
// Common layout: label element in the same form-item container.
var container = el.closest
? el.closest('.el-form-item,.ant-form-item,.form-item,.form-group, li, tr')
: null;
if (container) {
var label = container.querySelector('label,.el-form-item__label,.ant-form-item-label,.label, th, td:first-child');
if (label &&!label.contains(el)) parts.push(label.textContent);
}
return parts.join(' ');
}

function descriptorFor(el) {
return [
labelTextFor(el),
el.getAttribute && el.getAttribute('aria-label'),
el.getAttribute && el.getAttribute('placeholder'),
el.getAttribute && el.getAttribute('title'),
el.name,
el.id
].filter(Boolean).join(' ');
}

function isVisible(el) {
if (el.disabled || el.readOnly) return false;
var style = window.getComputedStyle(el);
if (style.display === 'none' || style.visibility === 'hidden') return false;
return el.offsetParent!== null || style.position === 'fixed';
}

function fireEvents(el) {
['input', 'change', 'blur'].forEach(function (type) {
el.dispatchEvent(new Event(type, { bubbles: true}));
});
}

function setNativeValue(el, value) {
var proto = el.tagName === 'TEXTAREA'
? window.HTMLTextAreaElement.prototype
: window.HTMLInputElement.prototype;
var setter = Object.getOwnPropertyDescriptor(proto, 'value');
if (setter && setter.set) setter.set.call(el, value);
else el.value = value;
}

function adaptValue(el, value) {
var type = (el.getAttribute('type') || 'text').toLowerCase();
var v = String(value).trim();
if (type === 'date') {
var m = v.match(/(\d{4})[-/.年](\d{1,2})(?:[-/.月](\d{1,2}))?/);
if (!m) return null;
return m[1] + '-' + pad(m[2]) + '-' + pad(m[3] || '01');
}
if (type === 'month') {
var mm = v.match(/(\d{4})[-/.年](\d{1,2})/);
return mm? mm[1] + '-' + pad(mm[2]): null;
}
if (type === 'number') {
var num = v.match(/-?\d+(\.\d+)?/);
return num? num[0]: null;
}
return v;
}

function pad(n) {
n = String(n);
return n.length < 2? '0' + n: n;
}

function optionMatches(optionText, value) {
var o = normalize(optionText);
var v = normalize(value);
if (!o ||!v) return false;
if (o === v || o.indexOf(v)!== -1 || v.indexOf(o)!== -1) return true;
var syns = SYNONYMS[value] || [];
return syns.some(function (s) { return o === normalize(s);});
}

function fillElement(el, value) {
if (value == null || String(value).trim() === '') return false;
if (el.tagName === 'SELECT') {
for (var i = 0; i < el.options.length; i++) {
var opt = el.options[i];
if (optionMatches(opt.text, value) || optionMatches(opt.value, value)) {
el.selectedIndex = i;
fireEvents(el);
return true;
}
}
return false;
}
var adapted = adaptValue(el, value);
if (adapted == null) return false;
el.focus();
setNativeValue(el, adapted);
fireEvents(el);
return true;
}

var lastUnmatched = [];

function fillForm(profile) {
profile = profile || {};
var filled = [];
var unmatched = [];
var handledRadioGroups = {};

var elements = Array.prototype.slice.call(
document.querySelectorAll('input, textarea, select')
);

elements.forEach(function (el) {
var type = (el.getAttribute('type') || 'text').toLowerCase();
if (['hidden', 'password', 'file', 'submit', 'button', 'reset', 'image', 'checkbox'].indexOf(type)!== -1) return;
if (!isVisible(el)) return;

var descriptor = descriptorFor(el);

if (type === 'radio') {
var groupName = el.name || descriptor;
if (handledRadioGroups[groupName]) return;
// Group label usually sits outside the individual radio labels,
// so also look at the container text.
var container = el.closest? el.closest('fieldset,.el-form-item,.ant-form-item,.form-item,.form-group, li, tr'): null;
var groupDescriptor = descriptor + ' ' + (container? container.textContent.slice(0, 60): '');
var radioKey = matchKey(groupDescriptor);
if (!radioKey ||!profile[radioKey]) return;
handledRadioGroups[groupName] = true;
var radios = el.name
? Array.prototype.slice.call(document.querySelectorAll('input[type="radio"][name="' + CSS.escape(el.name) + '"]'))
: [el];
for (var i = 0; i < radios.length; i++) {
var radioLabel = labelTextFor(radios[i]) || radios[i].value;
if (optionMatches(radioLabel, profile[radioKey]) || optionMatches(radios[i].value, profile[radioKey])) {
radios[i].checked = true;
fireEvents(radios[i]);
radios[i].dispatchEvent(new Event('click', { bubbles: true}));
filled.push(radioKey);
return;
}
}
return;
}

var key = matchKey(descriptor);
if (!key) {
// Skip-listed fields (emergency contact, captcha, ...) must never be
// offered to the optional AI mapping either: "never fill" means never.
if (descriptor.trim() && !shouldSkip(descriptor)) {
unmatched.push({ index: unmatched.length, label: descriptor.trim().slice(0, 80), el: el});
}
return;
}
if (!profile[key]) return;
if (fillElement(el, profile[key])) filled.push(key);
});

lastUnmatched = unmatched;
return {
filledCount: filled.length,
filledKeys: filled,
unmatched: unmatched.map(function (u) { return { index: u.index, label: u.label};})
};
}

// Fill previously-unmatched fields using an explicit index -> key map
// (used by the optional AI mapping in the popup; values stay local).
function fillMapped(profile, mapping) {
var filled = 0;
(mapping || []).forEach(function (item) {
var target = lastUnmatched[item.index];
if (target && !shouldSkip(descriptorFor(target.el)) &&
profile[item.key] && fillElement(target.el, profile[item.key])) {
filled++;
}
});
return { filledCount: filled};
}

// Expose pure helpers for the Node test suite.
if (typeof module!== 'undefined' && module.exports) {
module.exports = {
RULES: RULES,
normalize: normalize,
shouldSkip: shouldSkip,
matchKey: matchKey,
optionMatches: optionMatches
};
}

if (typeof chrome!== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
if (!window.__campusApplyHelperLoaded) {
window.__campusApplyHelperLoaded = true;
chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
if (!message) return;
if (message.type === 'CAH_FILL') {
sendResponse(fillForm(message.profile || {}));
} else if (message.type === 'CAH_FILL_MAPPED') {
sendResponse(fillMapped(message.profile || {}, message.mapping || []));
}
});
}
}
})();
