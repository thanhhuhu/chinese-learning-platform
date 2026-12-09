import { describe, expect, it } from 'vitest';
import { splitSentences } from './LessonEditorPage';

describe('splitSentences', () => {
  it('splits at Chinese sentence punctuation and line breaks', () => {
    expect(splitSentences('今天天气很好。我们去公园吧！\n你想去吗？好')).toEqual(['今天天气很好。', '我们去公园吧！', '你想去吗？', '好']);
  });
  it('keeps closing quotes with their sentence', () => {
    expect(splitSentences('他说：“我来了。”然后走了。')).toEqual(['他说：“我来了。”', '然后走了。']);
  });
});
