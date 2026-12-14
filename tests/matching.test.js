'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { matchKey, shouldSkip, optionMatches, RULES } = require('../content.js');

test('matches common Chinese field labels', () => {
  assert.equal(matchKey('姓名'), 'fullName');
  assert.equal(matchKey('手机号码'), 'phone');
  assert.equal(matchKey('电子邮箱'), 'email');
  assert.equal(matchKey('毕业院校'), 'school');
  assert.equal(matchKey('专业'), 'major');
  assert.equal(matchKey('最高学历'), 'degree');
  assert.equal(matchKey('实习经历'), 'internshipExperience');
  assert.equal(matchKey('自我评价'), 'selfIntro');
});

test('specific keywords beat generic ones', () => {
  // "电子邮箱" contains no address keyword confusion; "期望工作城市"
  // must not collapse into current city.
  assert.equal(matchKey('邮箱地址'), 'email');
  assert.equal(matchKey('通讯地址'), 'address');
  assert.equal(matchKey('期望工作城市'), 'expectedCity');
  assert.equal(matchKey('现居城市'), 'currentCity');
  assert.equal(matchKey('预计毕业时间'), 'graduationDate');
});

test('matches English labels and name/id attributes', () => {
  assert.equal(matchKey('Full Name'), 'fullName');
  assert.equal(matchKey('mobile'), 'phone');
  assert.equal(matchKey('email'), 'email');
  assert.equal(matchKey('university'), 'school');
  assert.equal(matchKey('graduationDate'), 'graduationDate');
});

test('never fills emergency contact, captcha or password fields', () => {
  assert.equal(matchKey('紧急联系人姓名'), null);
  assert.equal(matchKey('紧急联系人电话'), null);
  assert.equal(matchKey('父亲姓名'), null);
  assert.equal(matchKey('验证码'), null);
  assert.equal(matchKey('登录密码'), null);
  assert.equal(matchKey('用户名'), null);
  assert.equal(shouldSkip('推荐人邮箱'), true);
});

test('unknown fields return null instead of guessing', () => {
  assert.equal(matchKey('是否接受调剂'), null);
  assert.equal(matchKey(''), null);
  assert.equal(matchKey(null), null);
});

test('select/radio option synonyms', () => {
  assert.equal(optionMatches('本科', '本科'), true);
  assert.equal(optionMatches('学士', '本科'), true);
  assert.equal(optionMatches('研究生', '硕士'), true);
  assert.equal(optionMatches('男性', '男'), true);
  assert.equal(optionMatches('团员', '共青团员'), true);
  assert.equal(optionMatches('博士', '本科'), false);
});

test('every rule key has a matching popup field', () => {
  const popup = fs.readFileSync(path.join(__dirname, '..', 'popup.js'), 'utf8');
  for (const rule of RULES) {
    assert.ok(
      popup.includes("key: '" + rule.key + "'"),
      'popup.js is missing field for rule key: ' + rule.key
    );
  }
});

test('manifest is valid MV3 with minimal permissions', () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8')
  );
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(
    [...manifest.permissions].sort(),
    ['activeTab', 'scripting', 'storage']
  );
  assert.equal(manifest.action.default_popup, 'popup.html');
  assert.ok(!manifest.host_permissions, 'must not request host permissions');
});
