import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./hooks/useAuth";
import ProtectedRoute from "./components/ProtectedRoute";
import DashboardLayout from "./layouts/DashboardLayout";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import SkillsSetupPage from "./pages/SkillsSetupPage";
import DashboardPage from "./pages/DashboardPage";
import ResumeAnalyzerPage from "./pages/ResumeAnalyzerPage";
import JobRecommendationsPage from "./pages/JobRecommendationsPage";
import SkillGapPage from "./pages/SkillGapPage";
import LearningRoadmapPage from "./pages/LearningRoadmapPage";
import LearningWorkspacePage from "./pages/LearningWorkspacePage";
import InterviewPrepPage from "./pages/InterviewPrepPage";
import ProfilePage from "./pages/ProfilePage";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route
            path="/setup"
            element={
              <ProtectedRoute>
                <SkillsSetupPage />
              </ProtectedRoute>
            }
          />

          <Route
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/resume" element={<ResumeAnalyzerPage />} />
            <Route path="/recommendations" element={<JobRecommendationsPage />} />
            <Route path="/skill-gap" element={<SkillGapPage />} />
            <Route path="/roadmap" element={<LearningRoadmapPage />} />
            <Route path="/learning" element={<LearningWorkspacePage />} />
            <Route path="/learning/:skillSlug" element={<LearningWorkspacePage />} />
            <Route path="/interview-prep" element={<InterviewPrepPage />} />
            <Route path="/profile" element={<ProfilePage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
