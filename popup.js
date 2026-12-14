'use strict';

/*
 * Job Application Autofill - popup
 * Profile and settings live only in chrome.storage.local on this device.
 * Nothing is uploaded anywhere, except (optionally, off by default) the
 * *names* of unmatched form fields sent to an API endpoint the user
 * configures themselves. Profile values never leave the device.
 */

// Field definitions: key must match the matching rules in content.js.
var FIELDS = [
  { key: 'fullName', label: '姓名', type: 'text', placeholder: '请输入姓名' },
  { key: 'gender', label: '性别', type: 'select', options: ['', '男', '女'] },
  { key: 'birthDate', label: '出生日期', type: 'date' },
  { key: 'phone', label: '手机号', type: 'tel', placeholder: '请输入手机号' },
  { key: 'email', label: '邮箱', type: 'email', placeholder: '请输入邮箱' },
  { key: 'wechat', label: '微信号', type: 'text' },
  { key: 'idNumber', label: '证件号码（可选，敏感信息，只存本机）', type: 'text', placeholder: '不放心可以不填' },
  { key: 'politicalStatus', label: '政治面貌', type: 'select', options: ['', '群众', '共青团员', '中共预备党员', '中共党员', '其他'] },
  { key: 'currentCity', label: '现居城市', type: 'text' },
  { key: 'hometown', label: '籍贯', type: 'text' },
  { key: 'address', label: '通讯地址', type: 'text' },
  { key: 'school', label: '毕业院校', type: 'text' },
  { key: 'major', label: '专业', type: 'text' },
  { key: 'degree', label: '最高学历', type: 'select', options: ['', '高中', '大专', '本科', '硕士', '博士'] },
  { key: 'enrollmentDate', label: '入学时间', type: 'month' },
  { key: 'graduationDate', label: '毕业时间', type: 'month' },
  { key: 'gpa', label: '绩点 / 平均成绩', type: 'text' },
  { key: 'classRank', label: '成绩排名', type: 'text', placeholder: '例如 5/60 或 前10%' },
  { key: 'englishLevel', label: '英语水平', type: 'text', placeholder: '例如 CET-4 / CET-6 / 雅思6.5' },
  { key: 'skills', label: '技能特长', type: 'textarea' },
  { key: 'internshipExperience', label: '实习 / 工作经历', type: 'textarea' },
  { key: 'projectExperience', label: '项目经历', type: 'textarea' },
  { key: 'campusExperience', label: '校园经历', type: 'textarea' },
  { key: 'awards', label: '获奖情况', type: 'textarea' },
  { key: 'selfIntro', label: '自我评价', type: 'textarea' },
  { key: 'jobIntention', label: '求职意向 / 意向岗位', type: 'text' },
  { key: 'expectedCity', label: '期望工作城市', type: 'text' },
  { key: 'expectedSalary', label: '期望薪资', type: 'text' },
  { key: 'availableDate', label: '可到岗时间', type: 'text', placeholder: '例如 毕业后随时到岗' },
  { key: 'github', label: 'GitHub 主页', type: 'text' },
  { key: 'portfolio', label: '个人主页 / 作品集链接', type: 'text' }
];

var PROFILE_KEY = 'cahProfile';
var SETTINGS_KEY = 'cahSettings';

function $(id) { return document.getElementById(id); }

function setStatus(text, isError) {
  var el = $('status');
  el.textContent = text || '';
  el.className = 'status' + (isError ? ' error' : '');
}

function buildForm() {
  var form = $('profileForm');
  FIELDS.forEach(function (field) {
    var label = document.createElement('label');
    label.textContent = field.label;
    var input;
    if (field.type === 'textarea') {
      input = document.createElement('textarea');
    } else if (field.type === 'select') {
      input = document.createElement('select');
      field.options.forEach(function (opt) {
        var option = document.createElement('option');
        option.value = opt;
        option.textContent = opt || '请选择';
        input.appendChild(option);
      });
    } else {
      input = document.createElement('input');
      input.type = field.type;
    }
    input.id = 'field-' + field.key;
    input.dataset.key = field.key;
    if (field.placeholder) input.placeholder = field.placeholder;
    label.appendChild(input);
    form.appendChild(label);
  });
}

function readProfileFromForm() {
  var profile = {};
  FIELDS.forEach(function (field) {
    var el = $('field-' + field.key);
    var value = el ? el.value.trim() : '';
    if (value) profile[field.key] = value;
  });
  return profile;
}

function writeProfileToForm(profile) {
  profile = profile || {};
  FIELDS.forEach(function (field) {
    var el = $('field-' + field.key);
    if (el) el.value = profile[field.key] || '';
  });
}

function storageGet(keys) {
  return chrome.storage.local.get(keys);
}

function storageSet(obj) {
  return chrome.storage.local.set(obj);
}

async function saveProfile(showMessage) {
  var profile = readProfileFromForm();
  var data = {};
  data[PROFILE_KEY] = profile;
  await storageSet(data);
  if (showMessage) setStatus('资料已保存到本机（共 ' + Object.keys(profile).length + ' 项）。');
  return profile;
}

function readSettingsFromForm() {
  return {
    aiEnabled: $('aiEnabled').checked,
    apiBaseUrl: $('apiBaseUrl').value.trim().replace(/\/+$/, ''),
    apiKey: $('apiKey').value.trim(),
    apiModel: $('apiModel').value.trim()
  };
}

async function saveSettings(showMessage) {
  var settings = readSettingsFromForm();
  var data = {};
  data[SETTINGS_KEY] = settings;
  await storageSet(data);
  if (showMessage) setStatus('设置已保存到本机。');
  return settings;
}

/*
 * Optional AI mapping: sends only unmatched field *labels* plus the list
 * of profile keys that have values. Profile values are never sent.
 * Returns [{index, key}] or [] on any failure.
 */
async function aiMapFields(settings, unmatched, availableKeys) {
  if (!settings.apiBaseUrl || !settings.apiKey || !settings.apiModel) return [];
  var prompt = [
    '你是表单字段分类器。下面是网申表单中未识别的字段名称列表（带序号），',
    '以及可填的资料项 key 列表。判断每个字段应该填哪一项，',
    '只输出 JSON 数组，格式 [{"index":0,"key":"phone"}]，无法判断的不要输出。',
    '资料项 key：' + availableKeys.join(', '),
    '字段列表：' + JSON.stringify(unmatched)
  ].join('\n');

  var response = await fetch(settings.apiBaseUrl + '/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + settings.apiKey
    },
    body: JSON.stringify({
      model: settings.apiModel,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0
    })
  });
  if (!response.ok) throw new Error('AI 接口返回 ' + response.status);
  var json = await response.json();
  var text = json.choices && json.choices[0] && json.choices[0].message
    ? json.choices[0].message.content
    : '';
  var match = String(text).match(/\[[\s\S]*\]/);
  if (!match) return [];
  var parsed = JSON.parse(match[0]);
  return parsed.filter(function (item) {
    return item && typeof item.index === 'number' && availableKeys.indexOf(item.key) !== -1;
  });
}

async function fillCurrentPage() {
  var btn = $('fillBtn');
  btn.disabled = true;
  try {
    var profile = await saveProfile(false);
    if (Object.keys(profile).length === 0) {
      setStatus('先在下面填好你的资料并保存，再点一键填表。', true);
      return;
    }
    var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    var tab = tabs[0];
    if (!tab || !/^(https?|file):/.test(tab.url || '')) {
      setStatus('当前页面不能填表，请打开网申表单页面再试。', true);
      return;
    }
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js']
    });
    var result = await chrome.tabs.sendMessage(tab.id, {
      type: 'CAH_FILL',
      profile: profile
    });
    var filled = result ? result.filledCount : 0;

    var settings = await saveSettings(false);
    if (settings.aiEnabled && result && result.unmatched && result.unmatched.length > 0) {
      try {
        var mapping = await aiMapFields(settings, result.unmatched, Object.keys(profile));
        if (mapping.length > 0) {
          var extra = await chrome.tabs.sendMessage(tab.id, {
            type: 'CAH_FILL_MAPPED',
            profile: profile,
            mapping: mapping
          });
          filled += extra ? extra.filledCount : 0;
        }
      } catch (aiError) {
        setStatus('已填 ' + filled + ' 项。AI 识别失败：' + aiError.message + '，请手动补齐剩余字段。', true);
        return;
      }
    }

    if (filled > 0) {
      setStatus('已填 ' + filled + ' 项。请逐项检查，确认无误后手动提交。');
    } else {
      setStatus('没找到能填的字段。可能是表单在弹窗/下一步里，打开后再点一次。', true);
    }
  } catch (error) {
    setStatus('填表失败：' + error.message + '。刷新页面后再试，或检查扩展是否允许访问此站点。', true);
  } finally {
    btn.disabled = false;
  }
}

function exportProfile() {
  var profile = readProfileFromForm();
  // API settings / keys are deliberately never exported.
  var payload = {
    app: 'job-application-autofill',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: profile
  };
  var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'job-application-autofill-profile.json';
  a.click();
  URL.revokeObjectURL(url);
  setStatus('已导出。文件里是你的简历资料，请妥善保管。');
}

function importProfile(file) {
  var reader = new FileReader();
  reader.onload = async function () {
    try {
      var parsed = JSON.parse(String(reader.result));
      var incoming = parsed && parsed.profile ? parsed.profile : parsed;
      if (!incoming || typeof incoming !== 'object') throw new Error('格式不对');
      var clean = {};
      FIELDS.forEach(function (field) {
        var value = incoming[field.key];
        if (typeof value === 'string' && value.trim()) clean[field.key] = value.trim();
      });
      writeProfileToForm(clean);
      await saveProfile(false);
      setStatus('导入成功，共 ' + Object.keys(clean).length + ' 项。');
    } catch (error) {
      setStatus('导入失败：' + error.message + '，请选择本扩展导出的 JSON 文件。', true);
    }
  };
  reader.readAsText(file);
}

async function init() {
  buildForm();
  var stored = await storageGet([PROFILE_KEY, SETTINGS_KEY]);
  writeProfileToForm(stored[PROFILE_KEY] || {});
  var settings = stored[SETTINGS_KEY] || {};
  $('aiEnabled').checked = Boolean(settings.aiEnabled);
  $('apiBaseUrl').value = settings.apiBaseUrl || '';
  $('apiKey').value = settings.apiKey || '';
  $('apiModel').value = settings.apiModel || '';

  $('fillBtn').addEventListener('click', fillCurrentPage);
  $('saveBtn').addEventListener('click', function () { saveProfile(true); });
  $('saveSettingsBtn').addEventListener('click', function () { saveSettings(true); });
  $('exportBtn').addEventListener('click', exportProfile);
  $('importFile').addEventListener('change', function (event) {
    if (event.target.files && event.target.files[0]) importProfile(event.target.files[0]);
    event.target.value = '';
  });
  $('clearBtn').addEventListener('click', async function () {
    if (!window.confirm('确定清空本机保存的全部资料和设置吗？此操作不可恢复。')) return;
    await chrome.storage.local.remove([PROFILE_KEY, SETTINGS_KEY]);
    writeProfileToForm({});
    $('aiEnabled').checked = false;
    $('apiBaseUrl').value = '';
    $('apiKey').value = '';
    $('apiModel').value = '';
    setStatus('已清空全部本地数据。');
  });
}

document.addEventListener('DOMContentLoaded', init);
