import { FlexWidget, TextWidget, type ColorProp } from 'react-native-android-widget';

import type { WidgetAction, WidgetSnapshot } from './snapshot';

// 홈 화면 위젯의 모양입니다. 일반 화면 부품(View, Text) 대신 위젯 전용 부품만 쓸 수 있어요.

type Palette = Record<'bg' | 'text' | 'sub' | 'feed' | 'feedDeep' | 'diaper' | 'sleep' | 'danger' | 'notice', ColorProp>;

const LIGHT: Palette = {
  bg: '#FFF9F4',
  text: '#2B2A33',
  sub: '#7A7787',
  feed: '#FFE3D3',
  feedDeep: '#C9591F',
  diaper: '#DCEBFF',
  sleep: '#E7E1FF',
  danger: '#D64545',
  notice: '#D9F2E6',
};

// 휴대폰이 다크 모드면 밤중에 눈부시지 않게 어두운 색으로
const DARK: Palette = {
  bg: '#1E1B26',
  text: '#F1EDF7',
  sub: '#A8A2B8',
  feed: '#4A3026',
  feedDeep: '#FFB48A',
  diaper: '#26374F',
  sleep: '#362F5C',
  danger: '#FF8A85',
  notice: '#1F4636',
};

type Size = { width: number; height: number };

export function renderLogWidget(s: WidgetSnapshot, size: Size) {
  return {
    light: <LogWidget s={s} size={size} c={LIGHT} />,
    dark: <LogWidget s={s} size={size} c={DARK} />,
  };
}

function LogWidget({ s, size, c }: { s: WidgetSnapshot; size: Size; c: Palette }) {
  const narrow = size.width < 230;
  const short = size.height < 130;
  // 위젯을 크게 놓으면 버튼도 커져서 누르기 쉬워요.
  const h = Math.round(Math.min(76, Math.max(46, size.height * 0.28)));
  const side = s.nextSide === 'breast_left' ? '왼쪽' : '오른쪽';
  const feedButtons = [
    <LogButton key="b" h={h} c={c} bg={c.feed} emoji="🤱" label={side} action={{ type: 'breast', side: s.nextSide }} />,
    <LogButton key="f" h={h} c={c} bg={c.feed} emoji="🍼" label={`${s.formulaMl}ml`} action={{ type: 'formula', ml: s.formulaMl }} />,
  ];
  const otherButtons = [
    <LogButton key="p" h={h} c={c} bg={c.diaper} emoji="💧" label="소변" action={{ type: 'pee' }} />,
    <LogButton key="d" h={h} c={c} bg={c.diaper} emoji="💩" label="대변" action={{ type: 'poop' }} />,
    <LogButton
      key="s"
      h={h}
      c={c}
      bg={c.sleep}
      emoji={s.sleeping ? '🌞' : '😴'}
      label={s.sleeping ? '깼어요' : '재웠어요'}
      action={{ type: s.sleeping ? 'wake' : 'sleep' }}
    />,
  ];

  return (
    <FlexWidget
      style={{
        width: 'match_parent',
        height: 'match_parent',
        backgroundColor: c.bg,
        borderRadius: 20,
        padding: short ? 8 : 12,
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
      clickAction="OPEN_APP"
      accessibilityLabel="꼬물노트 열기"
    >
      {short && s.notice ? null : (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'row' }}>
          <Info c={c} label="마지막 수유" value={s.lastFeed} color={c.text} narrow={narrow} />
          <Info c={c} label="다음 수유" value={s.nextFeed} color={s.late ? c.danger : c.feedDeep} narrow={narrow} />
        </FlexWidget>
      )}
      {/* 낮은 위젯은 자리가 없어서, 방금 기록한 안내가 있을 때만 시각 대신 보여 줘요. */}
      {short && !s.notice ? null : <StatusLine s={s} c={c} />}
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', flexGap: 6 }}>
        {feedButtons}
        {narrow ? null : otherButtons}
      </FlexWidget>
    </FlexWidget>
  );
}

function Info({ c, label, value, color, narrow }: { c: Palette; label: string; value: string; color: ColorProp; narrow: boolean }) {
  return (
    <FlexWidget style={{ flex: 1, width: 0, flexDirection: 'column' }}>
      <TextWidget text={label} style={{ fontSize: 12, color: c.sub }} allowFontScaling={false} maxLines={1} />
      <TextWidget
        text={value}
        style={{ fontSize: narrow ? 14 : 18, fontWeight: 'bold', color }}
        allowFontScaling={false}
        maxLines={1}
        truncate="END"
      />
    </FlexWidget>
  );
}

/** 평소에는 확인한 시각, 버튼을 누른 뒤에는 '기록했어요 · 되돌리기' */
function StatusLine({ s, c }: { s: WidgetSnapshot; c: Palette }) {
  if (s.notice) {
    return (
      <FlexWidget
        style={{
          width: 'match_parent',
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: c.notice,
          borderRadius: 10,
          paddingHorizontal: 10,
        }}
      >
        <FlexWidget style={{ flex: 1, width: 0 }}>
          <TextWidget text={s.notice.text} style={{ fontSize: 13, color: c.text }} allowFontScaling={false} maxLines={1} truncate="END" />
        </FlexWidget>
        {s.notice.undo ? (
          <TextWidget
            text="되돌리기"
            style={{ fontSize: 13, fontWeight: 'bold', color: c.feedDeep, paddingVertical: 6, paddingLeft: 12 }}
            allowFontScaling={false}
            clickAction="UNDO"
            clickActionData={s.notice.undo}
          />
        ) : null}
      </FlexWidget>
    );
  }
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
      <FlexWidget style={{ flex: 1, width: 0 }}>
        <TextWidget text={s.status} style={{ fontSize: 12, color: c.sub }} allowFontScaling={false} maxLines={1} truncate="END" />
      </FlexWidget>
      <TextWidget
        text="↻ 새로고침"
        style={{ fontSize: 12, color: c.sub, paddingVertical: 6, paddingLeft: 12 }}
        allowFontScaling={false}
        clickAction="REFRESH"
      />
    </FlexWidget>
  );
}

function LogButton({ h, c, bg, emoji, label, action }: { h: number; c: Palette; bg: ColorProp; emoji: string; label: string; action: WidgetAction }) {
  return (
    <FlexWidget
      style={{ flex: 1, width: 0, height: h, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderRadius: 12 }}
      clickAction="LOG"
      clickActionData={action}
      accessibilityLabel={`${label} 기록하기`}
    >
      <TextWidget text={emoji} style={{ fontSize: h > 60 ? 20 : 16, color: c.text }} allowFontScaling={false} />
      <TextWidget text={label} style={{ fontSize: h > 60 ? 12 : 11, fontWeight: 'bold', color: c.text }} allowFontScaling={false} maxLines={1} />
    </FlexWidget>
  );
}
