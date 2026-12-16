// Fictional game weights per thousand, not population statistics. Three age
// bands (under 18, adult, 65+) and a relative weighting for female residents.
import type { ConditionSpec } from '../../shared/packs/health';

const physical = 'physical', mental = 'mental', addiction = 'addiction';
export const CONDITIONS: ConditionSpec[] = [
  { id: 'low', kind: mental, name: 'Mild depression', rates: [12, 35, 30], female: 1.25, severity: [1, 1], line: "I've had some low days with depression. Short walks help me get out." },
  { id: 'depression', kind: mental, name: 'Major depression', rates: [6, 18, 16], female: 1.3, severity: [2, 3], line: "I live with depression. Even small plans can take a lot of energy." },
  { id: 'anxiety', kind: mental, name: 'Anxiety', rates: [25, 45, 30], female: 1.3, line: "Crowds can make me anxious. I like to find a quiet spot." },
  { id: 'panic', kind: mental, name: 'Panic disorder', rates: [3, 12, 7], female: 1.3, line: "I get panic attacks sometimes. I like knowing I can step outside." },
  { id: 'ptsd', kind: mental, name: 'PTSD', rates: [3, 14, 12], female: 1.2, line: "I live with PTSD. I prefer quieter places when I go out." },
  { id: 'bipolar', kind: mental, name: 'Bipolar disorder', rates: [1, 9, 6], line: "I have bipolar disorder. Keeping a regular routine matters to me." },
  { id: 'psychosis', kind: mental, name: 'Schizophrenia', rates: [0, 5, 4], line: "I have schizophrenia. Sometimes I need a little quiet time." },
  { id: 'adhd', kind: mental, name: 'ADHD', rates: [45, 22, 10], female: .8, line: "I have ADHD. I write down errands so I can keep track of them." },
  { id: 'ocd', kind: mental, name: 'OCD', rates: [4, 10, 7], line: "I have OCD. Sometimes it takes me a while to get out the door." },
  { id: 'memory', kind: mental, name: 'Dementia', rates: [0, 0, 63], line: "I have dementia. Familiar places are easier for me." },
  { id: 'alcohol', kind: addiction, name: 'Alcohol dependence', rates: [0, 25, 15], female: .7, line: "I've struggled with alcohol. I'm spending more time away from bars." },
  { id: 'opioids', kind: addiction, name: 'Opioid dependence', rates: [0, 7, 4], line: "I'm dealing with opioid dependence. Thanks for asking how I'm doing." },
  { id: 'meth', kind: addiction, name: 'Methamphetamine dependence', rates: [0, 4, 1], line: "I've struggled with meth use. I appreciate having someone to talk to." },
  { id: 'gambling', kind: addiction, name: 'Gambling addiction', rates: [0, 9, 6], line: "Gambling has been hard for me. I try to stay away from the casino." },
  { id: 'finger', kind: physical, name: 'Missing finger', rates: [1, 5, 10], line: "I lost a finger. I've learned different ways to grip things." },
  { id: 'toe', kind: physical, name: 'Missing toe', rates: [1, 3, 9], line: "I'm missing a toe. Finding comfortable shoes took time." },
  { id: 'eye', kind: physical, name: 'Sight in one eye', rates: [2, 7, 22], line: "I see out of one eye. It helps when people approach from my right." },
  { id: 'hearing', kind: physical, name: 'Hearing loss', rates: [4, 26, 180], line: "I'm hard of hearing. Please face me while we talk." },
  { id: 'knee', kind: physical, name: 'Knee pain', rates: [2, 20, 95], line: "My knee bothers me. I take my time when I walk." },
  { id: 'back', kind: physical, name: 'Back pain', rates: [3, 44, 90], line: "My back gets sore. I keep trips short when I can." },
  { id: 'asthma', kind: physical, name: 'Asthma', rates: [52, 45, 40], line: "I have asthma. I like taking breaks when I'm out." },
  { id: 'diabetes', kind: physical, name: 'Diabetes', rates: [3, 42, 132], line: "I have diabetes. Planning my day helps me keep regular meals." },
  { id: 'hand', kind: physical, name: 'Missing left hand', rates: [1, 2, 3], line: "I use my right hand for most things since I lost my left." },
  { id: 'scar', kind: physical, name: 'Scar', rates: [6, 18, 28], line: "I have a scar from an old injury. It's part of my story." },
];
