// Membership paths, their stages and what each stage requires.
// Plain JavaScript with no imports so the browser bundle and the Vercel API
// functions share exactly the same definitions.
//
// Requirement types (all checked against a member's progress snapshot):
//   lesson     a lesson marked read                      { id }
//   quiz       a lesson quiz, best score >= min          { id, min (fraction) }
//   boss       a weekly boss trial, best >= min correct  { id, min }
//   lab        a lab with at least n challenges done     { id, n }
//   cards      flashcards reviewed in total              { n }
//   blueprints saved Idea Lab blueprints with a prefix   { prefix, n }
//   module     a Manufacturing Academy lesson read and   { id, min (correct), of }
//              its knowledge check passed
//   production a Manufacturing Forge project created     { n }
//   review     a checkpoint Kamitron signs off on        { id }

const L = (id, label) => ({ type: 'lesson', id, label: `Read “${label}”` });
const Q = (id, label) => ({ type: 'quiz', id, min: 0.7, label: `Score 70% or more on the “${label}” quiz` });
const BOSS = (week) => ({ type: 'boss', id: `boss-w${week}`, week, min: 7, label: `Pass the week ${week} boss trial (7 of 10)` });
const LAB = (id, label, n = 1) => ({ type: 'lab', id, n, label: `Complete ${n === 1 ? 'a challenge' : `${n} challenges`} in the ${label}` });
const MOD = (id, label) => ({ type: 'module', id, min: 2, of: 3, label: `Read “${label}” and pass its knowledge check` });
const REVIEW = (id, label) => ({ type: 'review', id, label });

export const LESSONS = {
  w1l1: 'What a Robot Actually Is', w1l2: 'Anatomy of a Robot', w2l3: 'Proprioception', w2l4: 'Exteroception and Machine Vision',
  w3l5: 'Actuators, Motors and Drives', w3l6: 'Control Systems: PID', w4l7: 'Kinematics I', w4l8: 'Kinematics II',
  w5l9: 'Dynamics, Locomotion and Gait', w5l10: 'Embedded Systems and Real-Time Control', w6l11: 'AI, Perception and State Estimation',
  w6l12: 'Autonomy, Planning and Learning', w7l13: 'Robot Software, ROS 2 and the Industrial IoT', w7l14: 'Safety, Standards, Ethics and Human Factors',
  w8l15: 'Prototyping, CAD and Manufacturing', w8l16: 'Capstone and Future Frontiers',
};
export const LAB_NAMES = {
  'robot-arm': 'Kinematics Bench', 'pid-drone': 'PID Flight Bench', swarm: 'Swarm Bench', kalman: 'Sensor Fusion Bench',
  mycelium: 'Mycelial Network lab', bloch: 'Bloch Sphere lab', 'gear-train': 'Gear Train lab', 'energy-field': 'Energy Frontier Bench',
  'vision-grid': 'Perception Bench', gait: 'Locomotion Bench',
};

function week(n, title, theme, lessonIds, labId) {
  return {
    id: `week-${n}`,
    title: `Week ${n} · ${title}`,
    summary: theme,
    requirements: [
      ...lessonIds.flatMap((id) => [L(id, LESSONS[id]), Q(id, LESSONS[id])]),
      LAB(labId, LAB_NAMES[labId]),
      BOSS(n),
    ],
  };
}

export const PATHS = [
  {
    id: 'robotics',
    name: 'Robotics Engineering',
    tagline: 'Eight weeks from “what is a robot” to a capstone build.',
    glyph: 'forge',
    baselineDaysPerStage: 7,
    stages: [
      week(1, 'The Spark and the Frame', 'What robots are, and what they are made of', ['w1l1', 'w1l2'], 'robot-arm'),
      week(2, 'Giving the Machine Senses', 'Encoders, IMUs and machine vision', ['w2l3', 'w2l4'], 'kalman'),
      week(3, 'Muscle and Nerve', 'Actuators, drives and control loops', ['w3l5', 'w3l6'], 'pid-drone'),
      week(4, 'The Geometry of Motion', 'Frames, forward and inverse kinematics', ['w4l7', 'w4l8'], 'robot-arm'),
      week(5, 'Dynamics and the Embedded Core', 'Locomotion, gait and real-time firmware', ['w5l9', 'w5l10'], 'gait'),
      week(6, 'The Thinking Machine', 'Perception, estimation, planning and learning', ['w6l11', 'w6l12'], 'vision-grid'),
      week(7, 'The Nervous System at Scale', 'ROS 2, IoT, safety and ethics', ['w7l13', 'w7l14'], 'swarm'),
      week(8, 'Forge, Launch, Transcend', 'Manufacturing, capstone and living machines', ['w8l15', 'w8l16'], 'mycelium'),
      {
        id: 'capstone',
        title: 'Capstone · Show your build',
        summary: 'Build something real and walk Kamitron through it.',
        requirements: [REVIEW('capstone-build', 'Present your capstone build to Kamitron')],
      },
    ],
  },
  {
    id: 'mycelium',
    name: 'Mycelium Tech',
    tagline: 'Grow living materials and wire them into machines.',
    glyph: 'mycelium',
    baselineDaysPerStage: 7,
    stages: [
      {
        id: 'primer',
        title: 'Living systems primer',
        summary: 'Why fungi belong in engineering, and how this path works.',
        requirements: [L('w1l1', LESSONS.w1l1), L('w8l16', LESSONS.w8l16), Q('w8l16', LESSONS.w8l16)],
      },
      {
        id: 'network-lab',
        title: 'The mycelial network',
        summary: 'Grow a simulated network and measure how signals travel.',
        requirements: [LAB('mycelium', LAB_NAMES.mycelium, 3)],
      },
      {
        id: 'first-grow',
        title: 'Your first grow',
        summary: 'Follow the grow protocol and start a real culture, safely.',
        requirements: [REVIEW('first-grow', 'Share a photo of your inoculated substrate with Kamitron')],
      },
      {
        id: 'sensing',
        title: 'Sensing the living',
        summary: 'Sensors and signal processing for living materials.',
        requirements: [L('w2l3', LESSONS.w2l3), Q('w2l3', LESSONS.w2l3), LAB('kalman', LAB_NAMES.kalman)],
      },
      {
        id: 'blueprints',
        title: 'Choose your build',
        summary: 'Study living-machine blueprints and pick the ones you will build.',
        requirements: [{ type: 'blueprints', prefix: 'myc', n: 3, label: 'Save 3 mycelium blueprints from the Idea Lab' }],
      },
      {
        id: 'living-build',
        title: 'Build and document',
        summary: 'Make a living-material part and show what you learned.',
        requirements: [REVIEW('living-build', 'Walk Kamitron through your living-material build')],
      },
    ],
  },
  {
    id: 'manufacturing',
    name: 'Manufacturing',
    tagline: 'Take a product from prototype to a first production run.',
    glyph: 'pillar',
    baselineDaysPerStage: 5,
    stages: [
      { id: 'validate', title: 'Prove the product', summary: 'Evidence of demand before you spend on tooling.', requirements: [L('w8l15', LESSONS.w8l15), MOD('validate', 'Prove the product before the mold')] },
      { id: 'economics', title: 'Know your unit cost', summary: 'What one unit really costs, landed.', requirements: [MOD('economics', 'Know what one unit really costs')] },
      { id: 'suppliers', title: 'Find your partners', summary: 'Find and qualify production partners.', requirements: [MOD('suppliers', 'Find and qualify production partners')] },
      { id: 'samples', title: 'Sample and freeze', summary: 'Engineer, sample and freeze the design.', requirements: [MOD('samples', 'Engineer, sample and freeze the design')] },
      { id: 'quality', title: 'Quality and compliance', summary: 'Quality, compliance and who owns what.', requirements: [MOD('quality', 'Quality, compliance and ownership')] },
      {
        id: 'scale',
        title: 'Plan the run',
        summary: 'Fund the run and plan how the goods move.',
        requirements: [MOD('scale', 'Fund the run and move the goods'), { type: 'production', n: 1, label: 'Create a production project in the Manufacturing Forge' }],
      },
      { id: 'plan-review', title: 'Production review', summary: 'Review your production plan with Kamitron.', requirements: [REVIEW('production-plan', 'Review your production plan with Kamitron')] },
    ],
  },
];

export const PATH_BY_ID = Object.fromEntries(PATHS.map((p) => [p.id, p]));
export const WEEKLY_HOURS = [2, 4, 6, 10];
export const BASELINE_WEEKLY_HOURS = 6;
