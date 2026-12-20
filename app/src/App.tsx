import { Suspense, lazy, useEffect } from 'react';
import type { ReactNode } from 'react';
import { Shell } from './components/Shell';
import { Skeleton } from './components/ui';
import { Splash } from './components/Splash';
import { MasterAcceptance, MasterAcceptances } from './screens/MasterAcceptances';
import { Home } from './screens/Home';
import { MachineScreen } from './screens/Machine';
import { Machines } from './screens/Machines';
import { Overview } from './screens/Overview';
import { MyGuides } from './screens/MyGuides';
import { Onboarding } from './screens/Onboarding';
import { Repairs } from './screens/Repairs';
import { CertificatesPage } from './screens/portal/Certificates';
import { LogPage } from './screens/portal/LogPage';
import { ModelDetail } from './screens/portal/ModelDetail';
import { SettingsScreen } from './screens/Settings';
import { PartnerAcceptance, PartnerAcceptances } from './screens/partner/Acceptances';
import { PartnerChat, PartnerRequests } from './screens/partner/Requests';
import { CHECK, LIVE, ONBOARDING, OLD_LIVE, UJI, isPublic, resolveRoute } from './lib/nav';
import type { ClientRole } from './lib/relay';
import { matchPath, navigate, usePath } from './router';
import { DemoProvider } from './state/demo';
import { SettingsProvider, rememberLastPage, rememberPending, useSettings, useT } from './state/settings';
import { testPage } from './state/testmode';

// 3d-bildschirme werden erst bei bedarf geladen
const GuideScreen = lazy(() => import('./screens/Guide').then((m) => ({ default: m.GuideScreen })));
const CompleteScreen = lazy(() => import('./screens/Complete').then((m) => ({ default: m.CompleteScreen })));
const ChatScreen = lazy(() => import('./screens/Chat').then((m) => ({ default: m.ChatScreen })));
const Help = lazy(() => import('./screens/Help').then((m) => ({ default: m.Help })));
const LearnScreen = lazy(() => import('./screens/Learn').then((m) => ({ default: m.LearnScreen })));
const ModuleScreen = lazy(() => import('./screens/Learn').then((m) => ({ default: m.ModuleScreen })));
const PracticeScreen = lazy(() => import('./screens/Learn').then((m) => ({ default: m.PracticeScreen })));
const QuizScreen = lazy(() => import('./screens/Learn').then((m) => ({ default: m.QuizScreen })));
const TrainingScreen = lazy(() => import('./screens/Training').then((m) => ({ default: m.TrainingScreen })));
const TrainingChooser = lazy(() => import('./screens/TrainingChooser').then((m) => ({ default: m.TrainingChooser })));
const CheckPage = lazy(() => import('./screens/Check').then((m) => ({ default: m.CheckPage })));
const SealPage = lazy(() => import('./screens/partner/SealPage').then((m) => ({ default: m.SealPage })));
const AddMachine = lazy(() => import('./screens/portal/AddMachine').then((m) => ({ default: m.AddMachine })));
const PartnersPage = lazy(() => import('./screens/portal/Partners').then((m) => ({ default: m.PartnersPage })));
const QrPage = lazy(() => import('./screens/portal/QrPage').then((m) => ({ default: m.QrPage })));
const MasterSlots = lazy(() => import('./screens/MasterSlots').then((m) => ({ default: m.MasterSlots })));
const CallScreen = lazy(() => import('./screens/Call').then((m) => ({ default: m.CallScreen })));
const MasterCallScreen = lazy(() => import('./screens/MasterCall').then((m) => ({ default: m.MasterCallScreen })));
const PassportScreen = lazy(() => import('./screens/Passport').then((m) => ({ default: m.PassportScreen })));
const CertificatePage = lazy(() => import('./screens/CertificatePage').then((m) => ({ default: m.CertificatePage })));
const DashboardScreen = lazy(() => import('./screens/Dashboard').then((m) => ({ default: m.DashboardScreen })));
const RecorderScreen = lazy(() => import('./screens/Recorder').then((m) => ({ default: m.RecorderScreen })));

const LiveTechnician = lazy(() => import('./screens/Technician').then((m) => ({ default: m.TechnicianScreen })));
const LiveMaster = lazy(() => import('./screens/Meister').then((m) => ({ default: m.MeisterScreen })));
const LiveRegie = lazy(() => import('./screens/Regie').then((m) => ({ default: m.RegieScreen })));
const LiveStage = lazy(() => import('./screens/Stage').then((m) => ({ default: m.StageScreen })));
const UjiScreen = lazy(() => import('./screens/Uji').then((m) => ({ default: m.UjiScreen })));

// vollbild-ansichten der live-demo laufen ohne shell und ohne rollenwahl
const LIVE_SCREENS: Record<string, () => ReactNode> = {
  [LIVE.stage]: () => <LiveStage />,
  [LIVE.technician]: () => <LiveTechnician />,
  [LIVE.master]: () => <LiveMaster />,
  [LIVE.regie]: () => <LiveRegie />,
};

// vr-testmodus der jury: ebenfalls vollbild ohne shell, aber dunkel und ohne relay
const STANDALONE: Record<string, () => ReactNode> = {
  ...LIVE_SCREENS,
  [UJI]: () => <UjiScreen />,
};

const SCREENS: Record<string, () => ReactNode> = {
  [ONBOARDING]: () => <Onboarding />,
  '/': () => <Home />,
  '/overview': () => <Overview />,
  '/machine': () => <MachineScreen />,
  '/guides': () => <MyGuides />,
  '/repairs': () => <Repairs />,
  '/settings': () => <SettingsScreen />,
  '/learn': () => <LearnScreen />,
  '/training': () => <TrainingChooser />,
  '/help': () => <Help />,
  '/help/chat': () => <ChatScreen />,
  '/call': () => <CallScreen />,
  '/master/slots': () => <MasterSlots />,
  '/master/acceptances': () => <MasterAcceptances />,
  '/partner/requests': () => <PartnerRequests />,
  '/partner/acceptances': () => <PartnerAcceptances />,
  '/partner/seal': () => <SealPage />,
  '/passport': () => <PassportScreen />,
  '/passport/certificate': () => <CertificatePage />,
  '/recorder': () => <RecorderScreen />,
  '/portal/machines': () => <Machines />,
  '/portal/machines/new': () => <AddMachine />,
  '/portal/partners': () => <PartnersPage />,
  '/portal/certificates': () => <CertificatesPage />,
  '/dashboard': () => <DashboardScreen />,
};

function screenFor(path: string): ReactNode {
  const masterCall = matchPath('/master/call/:id', path);
  if (masterCall) return <MasterCallScreen key={masterCall.id} id={Number(masterCall.id)} />;
  const guide = matchPath('/guide/:id', path);
  if (guide) return <GuideScreen key={guide.id} id={guide.id} />;
  const complete = matchPath('/complete/:id', path);
  if (complete) return <CompleteScreen key={complete.id} id={complete.id} />;
  const machine = matchPath('/machine/:id', path);
  if (machine) return <MachineScreen key={machine.id} id={machine.id} />;
  const model = matchPath('/portal/model/:id', path);
  if (model) return <ModelDetail key={model.id} id={model.id} />;
  const log = matchPath('/portal/log/:id', path);
  if (log) return <LogPage key={log.id} serial={log.id} />;
  const qr = matchPath('/portal/qr/:id', path);
  if (qr) return <QrPage key={qr.id} id={qr.id} />;
  const check = matchPath(CHECK, path);
  if (check) return <CheckPage key={check.id} id={check.id} />;
  const request = matchPath('/partner/request/:id', path);
  if (request) return <PartnerChat key={request.id} threadId={request.id} />;
  const partnerAcceptance = matchPath('/partner/acceptance/:id', path);
  if (partnerAcceptance) return <PartnerAcceptance key={partnerAcceptance.id} id={partnerAcceptance.id} />;
  const masterAcceptance = matchPath('/master/acceptance/:id', path);
  if (masterAcceptance) return <MasterAcceptance key={masterAcceptance.id} id={masterAcceptance.id} />;
  // direktlink für die jury: /training/<maschine>/<aufgabe>
  const direct = matchPath('/training/:machine/:task', path);
  if (direct) return <TrainingScreen key={direct.task} guideId={direct.task} machineId={direct.machine} />;
  const training = matchPath('/training/:id', path);
  if (training) return <TrainingScreen key={training.id} guideId={training.id} />;
  const practice = matchPath('/learn/:id/practice', path);
  if (practice) return <PracticeScreen key={practice.id} id={practice.id} />;
  const quiz = matchPath('/learn/:id/quiz', path);
  if (quiz) return <QuizScreen key={quiz.id} id={quiz.id} />;
  const learn = matchPath('/learn/:id', path);
  if (learn) return <ModuleScreen key={learn.id} id={learn.id} />;
  return SCREENS[path]?.();
}

function Routes() {
  const path = usePath();
  const { role } = useSettings();
  const { t } = useT();

  // ohne rolle zum onboarding, adressen anderer rollen zur eigenen startseite
  const target = resolveRoute(role, path);
  // ohne rolle merkt sich die app das ziel, das onboarding führt danach dorthin. mit rolle die zuletzt offene seite
  // testmodus: besuchte seiten der laufenden aufgabe
  useEffect(() => testPage(path), [path]);
  useEffect(() => {
    if (!role && path !== ONBOARDING && !isPublic(path) && !STANDALONE[path]) rememberPending(`${path}${location.search}`);
    if (role && target === path && path !== ONBOARDING && !isPublic(path) && !STANDALONE[path]) rememberLastPage(role, path);
  }, [role, path, target]);
  useEffect(() => {
    // alte adressen der live-demo behalten ihre schalter, zum beispiel ?audience=1
    if (target !== path) navigate(OLD_LIVE[path] ? `${target}${location.search}` : target, true);
  }, [target, path]);

  const live = STANDALONE[path];
  // die live-bühne bleibt hell wie geprobt, auch wenn das gerät auf dunkel steht
  const isLive = Object.hasOwn(LIVE_SCREENS, path);
  useEffect(() => {
    if (isLive) document.documentElement.dataset.theme = 'light';
    else delete document.documentElement.dataset.theme;
  }, [isLive]);
  const splash = <Splash enabled={!live && !isPublic(path)} />;
  if (live) return <Suspense fallback={<p>{t('common.loading')}</p>}>{live()}</Suspense>;

  return (
    <>
    {splash}
    <Shell role={path === ONBOARDING || isPublic(path) ? null : role}>
      {target === path ? (
        <Suspense fallback={<Skeleton lines={3} />}>{screenFor(path)}</Suspense>
      ) : (
        <p data-redirect={target}>{t('common.loading')}</p>
      )}
    </Shell>
    </>
  );
}

// rolle am relay je seite, überall sonst gibt es keine verbindung
const RELAY_ROLES: Record<string, ClientRole> = {
  [LIVE.stage]: 'stage',
  [LIVE.technician]: 'technician',
  [LIVE.master]: 'meister',
  [LIVE.regie]: 'regie',
  '/dashboard': 'viewer',
};

function WithDemo({ children }: { children: ReactNode }) {
  const path = usePath();
  return <DemoProvider role={RELAY_ROLES[path] ?? null}>{children}</DemoProvider>;
}

export function App() {
  return (
    <SettingsProvider>
      <WithDemo>
        <Routes />
      </WithDemo>
    </SettingsProvider>
  );
}
