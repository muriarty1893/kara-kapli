import type { ComponentType } from 'react';
import AddBlocksSheetDemo from './AddBlocksSheetDemo';
import BottomTabsDemo from './BottomTabsDemo';
import CreateCollectionSheetDemo from './CreateCollectionSheetDemo';
import EventCardMorphDemo from './EventCardMorphDemo';
import FundTitleDemo from './FundTitleDemo';
import HighFiveDemo from './HighFiveDemo';
import type { DemoProps } from './kit';
import OnboardingChatDemo from './OnboardingChatDemo';
import PresenceDemo from './PresenceDemo';
import QuickActionsDemo from './QuickActionsDemo';
import TypingChatDemo from './TypingChatDemo';

export const OPENUI_DEMOS: Partial<Record<number, ComponentType<DemoProps>>> = {
  1: HighFiveDemo,
  2: OnboardingChatDemo,
  3: TypingChatDemo,
  4: PresenceDemo,
  5: FundTitleDemo,
  6: EventCardMorphDemo,
  7: BottomTabsDemo,
  8: QuickActionsDemo,
  9: AddBlocksSheetDemo,
  10: CreateCollectionSheetDemo,
};

export const OPENUI_READY_COUNT = Object.keys(OPENUI_DEMOS).length;
