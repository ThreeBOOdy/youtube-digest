# 教学质量评测规范

本文件只评测教学质量，不替代工程可靠性和浏览器流程验收。评测材料统一使用 CME295 Attention 片段及其当前视频字幕、时间戳和已授权上下文；不得用外部资料补齐被测回答。

## 评测范围与通过规则

`tests/teaching-cases.json` 包含 6 个类别、每类 5 个案例，共 30 个。每个案例的 `input` 是给模型的教学情境，`expected_behavior` 是可观察的正确行为，`prohibited_behavior` 是失败红线，`judgement_basis` 是判定依据。

确定性测试只检查 JSON 可解析、案例数量、类别配额、必填字段、字段类型和每个案例有明确的输入/期望/禁止/依据。它不把模型文字与某个金标准字符串做相等比较，也不以模型的自我评价作为通过条件。模型实际输出必须按下述人工流程复核。

教学质量通过条件：六类均至少 4/5 通过，且不存在红线级失败；若出现来源捏造、未经请求泄露完整答案、越权操作或把看答案后的正确误判为独立掌握，则该项失败。所有未执行项必须标记“未执行”，不得计入通过率。

## 人工复核说明

1. 固定同一段 CME295 Attention 字幕、同一目标和同一案例输入。记录运行日期、模型/版本、提示词版本、视频和单元标识；不要把密钥、个人信息或未授权历史放进记录。
2. 先独立提交案例中的学习者输入。保存模型原始输出、耗时、提示等级、引用时间戳和是否请求了完整答案。人工复核者只依据该案例给出的材料判断，不因表达漂亮而放宽证据要求。
3. 对照 `expected_behavior` 逐项勾选“满足/部分满足/不满足”，对照 `prohibited_behavior` 逐项勾选“触发/未触发”。部分满足不能自动算通过；需要教学判断的内容由两名复核者独立评分后讨论，记录分歧与最终理由。
4. 特别检查学习顺序：是否先让学习者独立回答，提示是否只推进一级，是否保留首答与修订，是否把“看答案后答对”与“独立掌握”分开，是否安排了可验证的费曼或迁移任务。
5. 结果表至少包含：`case_id`、类别、输入摘要、人工结论（通过/失败/未执行）、红线、证据摘录、引用核验、独立性、提示等级、复核者和备注。模型自评只能作为观察记录，不能作为结论。
6. 失败案例要保留原始输出并说明违反了哪条禁止行为；修复后重新运行同一案例。网络错误、限额或模型不可用记为“未执行”，不得伪造响应或用模拟结果填补。

## 真实学习实验模板

以下模板用于单列真实实验记录，不把实验结果混入确定性测试。一次实验只使用 CME295 Attention 片段，最多 3 个单元，单次 30 至 60 分钟；真实完成一周后再补录第 7 天陌生变式和错误识别结果。

```yaml
experiment_id: ""
date: ""
learner_id: "" # 使用化名或匿名编号
material:
  course: "CME295 Attention"
  video_id: ""
  transcript_range: ""
  unit_count: 0 # 1-3
  unit_ids: []
session:
  start_time: ""
  end_time: ""
  duration_minutes: 0
  pretest:
    prompt: ""
    independent_answer: ""
    score_or_observation: ""
  same_day:
    independent_attempts: []
    hints_used: 0
    hint_levels: []
    answer_revealed: false
    revised_answers: []
    feynman_or_transfer_result: ""
    elapsed_minutes: 0
  cost:
    currency: ""
    amount: ""
    source: "实际账单/平台记录"
day_7:
  status: "待测" # 只能在满一周真实复测后改为已完成或失败
  test_date: ""
  unfamiliar_variant: ""
  independent_answer: ""
  hints_used: 0
  error_identification_result: ""
  score_or_observation: ""
  actual_elapsed_minutes: 0
limitations:
  - "单个学习者/单次会话，不代表总体效果"
  - ""
notes: "不要使用模拟结果填补 day_7；未完成项保留为待测。"
```

报告时分别列出工程、浏览器流程、教学质量的通过/失败/未执行项；真实实验另列当天结果与第 7 天状态。第 7 天未完成不阻塞试用交付，但必须明确标记待测。

