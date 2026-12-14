"""Ticket 08. Run with python tests/study-browser.py and Playwright Chromium."""

import json
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
VIDEO = 'studyTest08'
WATCH = f'https://www.youtube.com/watch?v={VIDEO}'
LINES = ['平均速度等于总路程除以总时间。', '时间包括停留时间。', '下一节学习加速度。']
UNIT = '平均速度'
QUESTION = '怎样计算全程平均速度？'
HINT = '想想停车时计时器是否还在走。'
TRANSFER = '骑车十公里用半小时，又休息半小时，全程平均速度是多少？'
ANSWER = '十公里除以一小时，得到每小时十公里。'


@contextmanager
def browser(chromium, profile):
    errors = []

    def route_request(route):
        if route.request.url == WATCH and route.request.resource_type == 'document':
            route.fulfill(content_type='text/html; charset=utf-8', body=(
                '<title>运动学入门 - YouTube</title><link rel="icon" href="data:,">'
                '<h1>运动学入门</h1><video></video>'))
        else:
            errors.append(f'Blocked {route.request.url}')
            route.abort()

    with chromium.launch_persistent_context(
        profile, channel='chromium', headless=True, offline=True,
        args=[f'--disable-extensions-except={ROOT}', f'--load-extension={ROOT}',
              '--host-resolver-rules=MAP * ~NOTFOUND', '--no-proxy-server'],
    ) as context:
        context.set_default_timeout(10000)
        context.route('https://**/*', route_request)
        context.route('http://**/*', route_request)
        context.on('weberror', lambda event: errors.append(str(event.error)))
        yield context
        assert not errors, errors


def button(page, name):
    return page.get_by_role('button', name=name, exact=True)


def send(page, worker, action, task, result):
    button(page, action).click()
    dialog = page.get_by_role('dialog', name='发送前预览')
    confirm = button(dialog, '确认发送')
    full = dialog.get_by_label('授权发送完整字幕')
    expect(full).not_to_be_checked()
    if task == 'units':
        expect(confirm).to_be_disabled()
        full.check()
    preview = json.loads(dialog.locator('pre').text_content())
    assert preview['task'] == task
    data = preview['data']
    assert data['videoId'] == VIDEO
    assert [s['text'] for s in data['segments']] == (LINES if task == 'units' else LINES[:2])
    worker.evaluate('value => { self.nextReply = value }', result)
    confirm.click()
    expect(page.locator('#study')).not_to_have_attribute('inert', '')
    expect(page.locator('#study [role=status]')).to_be_empty()
    assert worker.evaluate('self.calls.at(-1)') == data


def answer(page, worker, text, feedback, correct=True, revision=False):
    page.get_by_label('作答前信心').select_option('中')
    page.get_by_label('修订回答' if revision else '你的回答').fill(text)
    button(page, '提交修订' if revision else '提交回答').click()
    expect(page.get_by_text(text, exact=True)).to_be_visible()
    send(page, worker, '请求反馈', 'feedback', {
        'correct': correct, 'feedback': feedback, 'errorType': 'reasoning', 'followUp': '',
    })
    expect(page.get_by_text(f'AI 反馈：{feedback}', exact=True)).to_be_visible()


def export(page, kind):
    with page.expect_download() as event:
        button(page, f'导出 {kind}').click()
    return event.value.path().read_bytes()


def train(context):
    DIST.mkdir(exist_ok=True)
    worker = (context.service_workers or [context.wait_for_event('serviceworker')])[0]
    origin = worker.url.rsplit('/', 1)[0]
    worker.evaluate('''async ({video, lines}) => {
        self.calls = [];
        self.fetch = async (url, init) => {
            if (url !== 'https://modelflare.dev/v1/chat/completions' || !self.nextReply) {
                self.calls.push('unexpected fetch');
                throw Error('Unexpected fetch');
            }
            const {messages} = JSON.parse(init.body);
            self.calls.push(JSON.parse(messages.at(-1).content));
            const content = JSON.stringify(self.nextReply);
            self.nextReply = null;
            return Response.json({choices:[{message:{content}}], usage:{total_tokens:10}});
        };
        await chrome.storage.local.set({
            ytd_settings: {provider:'modelflare', aiApiKey:'fixture-only'},
            ['digest_' + video]: {timestamp: Date.now(), transcriptText: lines.join(' '),
                transcript: lines.map((text,i) => ({text, start:i*10, duration:10}))}
        });
    }''', {'video': VIDEO, 'lines': LINES})

    page = context.new_page()
    page.set_viewport_size({'width': 380, 'height': 900})
    video = context.new_page()
    video.goto(WATCH)
    video.bring_to_front()
    page.goto(origin + '/sidepanel.html')
    expect(page.locator('#transcriptList')).to_contain_text(LINES[0])
    center = page.get_by_role('link', name='学习中心').evaluate('a => a.href')
    button(page, '进入深度学习').click()
    send(page, worker, '生成知识单元', 'units', {'units': [
        {'title': UNIT, 'first': 0, 'last': 1, 'importance': '高', 'pending': False},
        {'title': '加速度', 'first': 2, 'last': 2, 'importance': '中', 'pending': True},
    ]})
    expect(page.locator('#study article')).to_have_count(2)
    button(page, '选择').click()
    expect(page.get_by_role('heading', name=f'主动回忆 · {UNIT}')).to_be_visible()
    send(page, worker, '生成回忆题', 'question', {'question': QUESTION})
    expect(page.get_by_text(QUESTION, exact=True)).to_be_visible()
    answer(page, worker, '把各段速度相加再平均。', '请考虑每段所用的时间。', False)
    send(page, worker, '请求第 1 级提示', 'hint', {'hint': HINT})
    expect(page.get_by_text(f'第 1 级提示：{HINT}')).to_be_visible()
    page.locator('#study').evaluate('node => node.scrollTop = 0')
    page.screenshot(path=DIST / 'study-narrow.png')
    answer(page, worker, '总路程除以含停留的总时间。', '已计入停留时间。', revision=True)
    send(page, worker, '陌生迁移', 'transfer', {'question': TRANSFER})
    expect(page.get_by_text(TRANSFER, exact=True)).to_be_visible()
    answer(page, worker, ANSWER, '计算和单位均正确。')
    expect(page.get_by_text('迁移结果：正确')).to_be_visible()
    assert worker.evaluate('self.calls.length') == 7
    saved = export(page, 'JSON')
    due = json.loads(saved)['session']['reviews'][0]['dueAt']
    page.add_init_script(f'Date.now = () => {due + 1000}')
    page.goto(center)
    button(page, '继续学习').click()
    button(page, '跳过检查').click()
    send(page, worker, '开始第 7 天复测', 'retest', {'question': '轮船往返相同路程，如何求全程平均速度？'})
    answer(page, worker, '往返路程除以往返总耗时。', '计算正确。')
    measured = json.loads(export(page, 'JSON'))['session']
    assert measured['reviews'][0]['completedAt'] >= due
    assert measured['reviews'][0]['independent'] and measured['recovery'][-1]['skipped']
    return center, export(page, 'JSON')


def resume(context, center, backup):
    page = context.new_page()
    page.set_viewport_size({'width': 1280, 'height': 900})
    page.goto(center)
    expect(page.get_by_role('heading', name='学习中心')).to_be_visible()
    button(page, '继续学习').click()
    expect(page.get_by_text('往返路程除以往返总耗时。', exact=True)).to_be_visible()
    expect(page.get_by_text('已完成 · 独立首答 · 正确')).to_be_visible()
    page.screenshot(path=DIST / 'study-wide.png', full_page=True)
    saved = json.loads(backup)['session']
    assert json.loads(export(page, 'JSON'))['session'] == saved
    recall, transfer, retest = saved['rounds']
    assert retest['kind'] == 'retest' and saved['reviews'][0]['roundId'] == retest['id']
    first, revised = recall['attempts']
    assert first['independent'] and not first['feedback']['correct']
    assert not revised['independent'] and revised['hintLevel'] == 1 and revised['feedback']['correct']
    assert transfer['kind'] == 'transfer' and transfer['attempts'][0]['independent']
    assert saved['reviews'][0]['sourceRoundId'] == transfer['id']
    markdown = export(page, 'Markdown').decode('utf-8')
    for text in (WATCH, QUESTION, HINT, TRANSFER, ANSWER):
        assert text in markdown, text

    button(page, '返回学习中心').click()
    page.once('dialog', lambda dialog: dialog.accept())
    button(page, '删除记录').click()
    expect(page.get_by_text('最近学习 · 0')).to_be_visible()
    page.get_by_label('导入学习会话').set_input_files({
        'name': 'session.json', 'mimeType': 'application/json', 'buffer': backup,
    })
    page.locator('summary').filter(has_text='陌生迁移').click()
    expect(page.get_by_text(ANSWER, exact=True)).to_be_visible()
    restored = json.loads(export(page, 'JSON'))['session']
    assert restored['rounds'] == saved['rounds'] and restored['sendUnit'] is False


if __name__ == '__main__':
    with TemporaryDirectory() as profile, sync_playwright() as playwright:
        with browser(playwright.chromium, profile) as context:
            center, backup = train(context)
        with browser(playwright.chromium, profile) as context:
            resume(context, center, backup)
    print('PASS: offline MV3 study, recall, hint, revision, transfer, restart, JSON/Markdown and import')
