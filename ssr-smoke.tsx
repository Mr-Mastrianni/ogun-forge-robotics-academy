import Kamitron from '@/pages/Kamitron';
import SpecimenVault from '@/pages/SpecimenVault';
import { SPECIMENS } from '@/content/kamitron';
/**
 * SSR smoke test (development-only, not shipped).
 * Renders every route with renderToString to prove the component tree executes:
 * content wiring, chart blocks, tables, labs, store and derived collections.
 * Run:  npx vite build --ssr ssr-smoke.tsx --outDir .smoke && node .smoke/ssr-smoke.js
 */
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { Route, Routes } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import KamitronShell from '@/components/kamitron/KamitronShell';
import NotFound from '@/pages/NotFound';
import Apply from '@/pages/Apply';
import SignIn from '@/pages/SignIn';
import Portal from '@/pages/Portal';
import Admin from '@/pages/Admin';
import { MemberStaticProvider, type Access } from '@/lib/member';
import Privacy from '@/pages/Privacy';
import ProductionWorkspace from '@/components/manufacturing/ProductionWorkspace';
import Manufacturing from '@/pages/Manufacturing';
import ManufacturingLearn from '@/pages/ManufacturingLearn';
import { newProject } from '@/lib/manufacturing';
import Home from '@/pages/Home';
import SolarGenesis from '@/pages/SolarGenesis';
import Course from '@/pages/Course';
import MyceliumHub from '@/pages/MyceliumHub';
import LessonPage from '@/pages/LessonPage';
import Labs from '@/pages/Labs';
import QuizArena from '@/pages/QuizArena';
import BossQuizPage from '@/pages/BossQuizPage';
import Flashcards from '@/pages/Flashcards';
import Charts from '@/pages/Charts';
import Tables from '@/pages/Tables';
import Ideas from '@/pages/Ideas';
import IdeaDetail from '@/pages/IdeaDetail';
import Atlas from '@/pages/Atlas';
import Achievements from '@/pages/Achievements';
import ProgressPage from '@/pages/ProgressPage';
import Glossary from '@/pages/Glossary';
import Beyond from '@/pages/Beyond';
import { allProjects, bossQuizzes, flashcards, lessons, referenceTables, heritageEntries, allKeyTerms } from '@/content';

const testProject = newProject('Smoke production project');
testProject.id = 'smoke-project';
const ROUTES: [string, string][] = [
  ['/', 'KAMITRON'],
  ['/academy', 'ROBOTICS'],
  ['/kamitron', 'Inner Kingdom'],
  ['/services', 'Research collaborations'],
  ['/services#ai-consulting', 'caake.org'],
  ['/about', 'Our journey'],
  ['/community', 'Heal One Creek'],
  ['/contact', 'message-form'],
  ['/privacy', 'Privacy policy'],
  ['/no-such-page', 'not on the map'],
  ['/vault', 'Hyalos GX-8'],
  ...SPECIMENS.map(s => [`/vault?lab=${s.lab.id}&specimen=${s.id}`, s.name] as [string, string]),
  ['/manufacturing', 'Manufacturing Forge'],
  ['/manufacturing/project/smoke-project', 'Smoke production project'],
  ['/manufacturing/project/missing', 'Project not found'],
  ['/manufacturing/learn', 'Manufacturing Academy'],
  ...['validate', 'economics', 'suppliers', 'samples', 'quality', 'scale'].map(id => [`/manufacturing/learn/${id}`, 'Knowledge check'] as [string, string]),
  ['/manufacturing/learn/missing', 'does not exist'],
  ['/course', '8 weeks'],
  ['/mycelium', 'Mycelium'],
  ['/mycelium#protocol', 'Mycelium'],
  ['/lesson/w1l1', 'What a Robot Actually Is'],
  ['/lesson/w4l8', 'Inverse Kinematics'],
  ['/lesson/w8l16', 'Capstone'],
  ['/labs', 'Ten labs'],
  ['/labs/robot-arm', 'Kinematics Bench'],
  ['/labs/pid-drone', 'PID Flight Bench'],
  ['/labs/swarm', 'Swarm Bench'],
  ['/labs/kalman', 'Sensor Fusion Bench'],
  ['/labs/mycelium', 'Mycelial Network'],
  ['/labs/bloch', 'Bloch Sphere'],
  ['/labs/gear-train', 'Gear Train'],
  ['/labs/energy-field', 'Energy Frontier Bench'],
  ['/labs/vision-grid', 'Perception Bench'],
  ['/labs/gait', 'Locomotion Bench'],
  ['/lesson/w2l3', 'Proprioception'],
  ['/lesson/w3l5', 'Actuators'],
  ['/lesson/w5l10', 'Embedded'],
  ['/lesson/w6l11', 'State Estimation'],
  ['/lesson/w7l14', 'Safety'],
  ['/quiz', 'Quiz Arena'],
  ['/quiz/w3l6', 'PID'],
  ['/boss/1', 'Trial'],
  ['/flashcards', 'Flashcard Forge'],
  ['/charts', 'Charts'],
  ['/tables', 'Engineering Tables'],
  ['/ideas', 'Idea Lab'],
  ['/ideas/mycelium', 'mycelium'],
  ['/atlas', 'Heritage Atlas'],
  ['/achievements', 'Adinkra'],
  ['/progress', 'Progress'],
  ['/glossary', 'Glossary'],
  ['/beyond', 'even better'],
];

/** Pages rendered as a signed-out visitor: free pages open, the rest asks them to apply. */
const VISITOR_ROUTES: [string, string][] = [
  ['/academy', 'Learn to build'],
  ['/lesson/w1l1', 'free part of the academy'],
  ['/labs/robot-arm', 'Kinematics Bench'],
  ['/labs/pid-drone', 'for members'],
  ['/flashcards', 'for members'],
  ['/portal', 'for members'],
  ['/apply', 'Create your account'],
  ['/sign-in', 'Welcome back'],
  ['/admin', 'Admins only'],
];

function App() {
  return (
    <Routes>
      <Route element={<KamitronShell />}>
        <Route path="/" element={<SolarGenesis />} />
        <Route path="/kamitron" element={<Kamitron />} />
        <Route path="/vault" element={<SpecimenVault />} />
        {['services', 'about', 'community', 'contact'].map(path => <Route key={path} path={`/${path}`} element={<Kamitron />} />)}
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/apply" element={<Apply />} />
        <Route path="/sign-in" element={<SignIn />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route element={<Layout />}>
        <Route path="/portal" element={<Portal />} />
        <Route path="/academy" element={<Home />} />
        <Route path="/manufacturing" element={<Manufacturing />} />
        <Route path="/manufacturing/project/smoke-project" element={<ProductionWorkspace project={testProject} />} />
        <Route path="/manufacturing/project/:productionId" element={<Manufacturing />} />
        <Route path="/manufacturing/learn" element={<ManufacturingLearn />} />
        <Route path="/manufacturing/learn/:moduleId" element={<ManufacturingLearn />} />
        <Route path="/course" element={<Course />} />
        <Route path="/mycelium" element={<MyceliumHub />} />
        <Route path="/lesson/:lessonId" element={<LessonPage />} />
        <Route path="/labs" element={<Labs />} />
        <Route path="/labs/:labId" element={<Labs />} />
        <Route path="/quiz" element={<QuizArena />} />
        <Route path="/quiz/:lessonId" element={<QuizArena />} />
        <Route path="/boss" element={<QuizArena />} />
        <Route path="/boss/:week" element={<BossQuizPage />} />
        <Route path="/flashcards" element={<Flashcards />} />
        <Route path="/charts" element={<Charts />} />
        <Route path="/tables" element={<Tables />} />
        <Route path="/ideas" element={<Ideas />} />
        <Route path="/ideas/:projectId" element={<IdeaDetail />} />
        <Route path="/atlas" element={<Atlas />} />
        <Route path="/achievements" element={<Achievements />} />
        <Route path="/progress" element={<ProgressPage />} />
        <Route path="/glossary" element={<Glossary />} />
        <Route path="/beyond" element={<Beyond />} />
      </Route>
    </Routes>
  );
}

console.log('--- content inventory ---');
console.log(`lessons           ${lessons.length}`);
console.log(`quiz questions    ${lessons.reduce((a, l) => a + l.quiz.length, 0)} + ${bossQuizzes.reduce((a, b) => a + b.questions.length, 0)} boss`);
console.log(`flashcards        ${flashcards.length}`);
console.log(`key terms         ${allKeyTerms.length}`);
console.log(`reference tables  ${referenceTables.length}`);
console.log(`idea blueprints   ${allProjects.length}`);
console.log(`heritage entries  ${heritageEntries.length}`);
console.log('--- route renders ---');

let failures = 0;
const runs: [string, string, Access][] = [
  ...ROUTES.map(([p, n]) => [p, n, 'admin'] as [string, string, Access]),
  ...VISITOR_ROUTES.map(([p, n]) => [p, n, 'signed-out'] as [string, string, Access]),
];
for (const [path, needle, access] of runs) {
  try {
    const html = renderToString(
      <StaticRouter location={path}>
        <MemberStaticProvider access={access}>
          <App />
        </MemberStaticProvider>
      </StaticRouter>,
    );
    const ok = html.length > 1200 && html.includes(needle);
    if (!ok) failures++;
    console.log(`${ok ? 'PASS' : 'WEAK'}  ${access === 'signed-out' ? 'visitor ' : ''}${path.padEnd(24)} ${String(html.length).padStart(7)} chars  ${needle}`);
  } catch (err) {
    failures++;
    console.log(`FAIL  ${path.padEnd(24)} ${(err as Error).message.slice(0, 160)}`);
  }
}

console.log(failures === 0 ? '\nSMOKE_OK' : `\nSMOKE_FAILURES ${failures}`);
process.exit(failures === 0 ? 0 : 1);
