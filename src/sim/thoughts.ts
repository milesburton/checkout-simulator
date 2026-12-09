import type { Customer } from './Customer';
import { HelpReason, Mobility } from './types';

export interface Thought {
  text: string;
  /** True once the customer has been kept waiting long enough to be annoyed. */
  annoyed: boolean;
}

/** Seconds of waiting before a customer gets annoyed. */
export const ANNOYED_AFTER = 30;

const THOUGHTS: Readonly<Record<HelpReason, readonly [patient: string, annoyed: string]>> = {
  [HelpReason.AgeCheck]: ['Waiting for an ID check', 'Do I really look under 18?'],
  [HelpReason.MisBag]: [
    'Unexpected item in the bagging area?',
    'There is nothing in the bagging area!',
  ],
  [HelpReason.Suspicion]: ['But I have paid for everything!', 'Everyone is staring at me'],
  [HelpReason.ForgottenScan]: ['Did that one scan?', 'Can somebody fix this till?'],
  [HelpReason.Reach]: ['I can’t reach the scanner', 'Who designed these things?'],
};

/** A word for a mood from 0 to 100. */
export function moodWord(mood: number): string {
  if (mood >= 70) return 'Happy';
  if (mood >= 45) return 'Content';
  if (mood >= 25) return 'Fed up';
  return 'Furious';
}

/** How the incident feed describes somebody, by how they get about. */
export const MOBILITY_NAMES: Readonly<Record<Mobility, string>> = {
  [Mobility.OnFoot]: 'A shopper',
  [Mobility.Wheelchair]: 'A wheelchair user',
  [Mobility.PushedWheelchair]: 'A wheelchair user and their carer',
  [Mobility.Pushchair]: 'A parent with a pushchair',
  [Mobility.Scooter]: 'Somebody on a mobility scooter',
};

/** What a customer at a locked self-checkout is thinking. */
export function thoughtFor(reason: HelpReason, secondsWaiting: number): Thought {
  const annoyed = secondsWaiting >= ANNOYED_AFTER;
  return { text: THOUGHTS[reason][annoyed ? 1 : 0], annoyed };
}

/** What a courier at the collection point is thinking. */
export function courierThought(secondsWaiting: number): Thought {
  const annoyed = secondsWaiting >= ANNOYED_AFTER * 2;
  return { text: annoyed ? 'I have two more drops to make!' : 'Order to collect', annoyed };
}

/** What an angry customer is shouting about. */
export function grievance({ suspected, wasGuilty, queueSeconds }: Customer): string {
  if (suspected && !wasGuilty) return 'You called me a thief!';
  const minutes = Math.round(queueSeconds / 60);
  if (minutes >= 2) return `${minutes} minutes in that queue!`;
  return 'Why does nobody help?';
}
