import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '@/components/AppShell';
import { Home } from '@/pages/Home';
import { SceneSelection, StyleSelection } from '@/pages/Selection';
import { ShootingSetup } from '@/pages/Setup';
import { ShootingPlan } from '@/pages/Plan';
import { PoseCoach } from '@/pages/PoseCoach';
import { TaskScreen } from '@/pages/Task';
import { TargetLibrary } from '@/pages/TargetLibrary';
import { EnvironmentAnalysis } from '@/pages/EnvironmentAnalysis';
import { Guide } from '@/pages/Guide';
import { WifeProfile } from '@/pages/WifeProfile';
import { Settings } from '@/pages/Settings';
import { PrivacySettings } from '@/pages/PrivacySettings';
import { PhotoGallery } from '@/pages/Gallery';
import { CameraStudio } from '@/pages/CameraStudio';
import { PhotoPreview } from '@/pages/PhotoPreview';
import { PhotoDetail } from '@/pages/PhotoDetail';
import { SocialSharing } from '@/pages/SocialSharing';
import { BeautyStudio } from '@/pages/Beauty';
import {
  CompositionCheck, PhotoAnalysis, PhotoCompare,
} from '@/pages/Pending';

export const routes = [
  {
    element: <AppShell />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/guide', element: <Guide /> },
      { path: '/scenes', element: <SceneSelection /> },
      { path: '/styles', element: <StyleSelection /> },
      { path: '/setup', element: <ShootingSetup /> },
      { path: '/environment', element: <EnvironmentAnalysis /> },
      { path: '/plan', element: <ShootingPlan /> },
      { path: '/task', element: <TaskScreen /> },
      { path: '/targets', element: <TargetLibrary /> },
      { path: '/pose-coach', element: <PoseCoach /> },
      { path: '/camera', element: <CameraStudio /> },
      { path: '/composition', element: <CompositionCheck /> },
      { path: '/preview', element: <PhotoPreview /> },
      { path: '/gallery', element: <PhotoGallery /> },
      { path: '/analysis', element: <PhotoAnalysis /> },
      { path: '/compare', element: <PhotoCompare /> },
      { path: '/gallery/:id', element: <PhotoDetail /> },
      { path: '/beauty', element: <BeautyStudio /> },
      { path: '/share', element: <SocialSharing /> },
      { path: '/share/:id', element: <SocialSharing /> },
      { path: '/profile', element: <WifeProfile /> },
      { path: '/settings', element: <Settings /> },
      { path: '/privacy', element: <PrivacySettings /> },
      { path: '*', element: <Home /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
