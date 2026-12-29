// Study tips (batch I, 28 Dec): the words of the page opened by choice from the end of the Study tab. Static
// information from the study reference (part 1: testing and spacing; part 2 §2.3–2.5: breaks; part 4.1: what helps
// when studying), in the approved mockup's wording. The heading "Dyslexia and study" is the owner's choice, the one
// place a screen names a condition: nothing is asked, stored, inferred or switched on because of it.

/** One tip: its title, one or two short lines, and (Plan extra time) a way to the setting it talks about. */
export interface StudyTip {
  t: string;
  b: string;
  /** The words of a link to the exam sheet, where "Plan with extra time" is set (once Hours needed has a number). */
  link?: string;
}
export interface StudyTipSection {
  heading: string;
  tips: readonly StudyTip[];
}

export const STUDY_TIPS: readonly StudyTipSection[] = [
  {
    heading: 'For everyone',
    tips: [
      { t: 'Test yourself rather than re-read', b: 'Close the book, write or say what you remember, then check.' },
      {
        t: 'Space your reviews out',
        b: 'Come back to a topic after a day, then a few days, then a week or two, then about a month.',
      },
      {
        t: 'Take short breaks',
        b: 'About 5 to 10 minutes each hour. Get up and move if you can. The study timer is there if you want it.',
      },
    ],
  },
  {
    heading: 'Dyslexia and study',
    tips: [
      {
        t: 'Plan extra time',
        b: 'If reading or writing takes you longer, add time to your plan. On an exam, add the hours you need, then pick +25%, +50% or +100%.',
        link: 'Plan with extra time',
      },
      {
        t: 'Use your phone’s read-aloud',
        // iOS 26 renamed Spoken Content to Read & Speak (Apple, AbilityNet's iOS 26 guide; checked 28 Dec). Android: the
        // shortcut is what turns it on (checked 29 Dec).
        b: 'Have notes and long text read to you. It needs turning on once. iPhone: Settings › Accessibility › Read & Speak (Spoken Content on older iPhones), then turn on Speak Selection. Android: Settings › Accessibility › Select to Speak, then turn on Select to Speak shortcut (the name can vary).',
      },
      { t: 'Keep notes short and structured', b: 'Headings, one idea per line, key point first.' },
      {
        t: 'Test yourself, and start reviews earlier',
        b: 'When reading takes you longer, re-reading costs the most time. Spellings, names and lists may need more goes, so begin spaced reviews sooner.',
      },
      { t: 'Mind maps, if you like them', b: 'Handy for planning essays and linking topics. Optional.' },
      {
        t: 'Special fonts and coloured overlays',
        b: 'No reliable evidence they help. Use them if you like them.',
      },
    ],
  },
];
