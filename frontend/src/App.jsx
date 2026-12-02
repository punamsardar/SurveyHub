import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import SurveyListPage from './pages/SurveyListPage';
import SurveyEditorPage from './pages/SurveyEditorPage';
import SurveyTemplatesPage from './pages/SurveyTemplatesPage';
import AvailableSurveysPage from './pages/AvailableSurveysPage';
import TakeSurveyPage from './pages/TakeSurveyPage';
import SubmissionSuccessPage from './pages/SubmissionSuccessPage';
import NotFoundPage from './pages/NotFoundPage';
import Loading from './components/Loading';

const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const ResultsPage = lazy(() => import('./pages/ResultsPage'));

function ProtectedRoute({ children, role }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to={user.role === 'admin' ? '/admin' : '/surveys'} replace />;
  return children;
}

export default function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to={user.role === 'admin' ? '/admin' : '/surveys'} replace /> : <LoginPage />} />
      <Route path="/register" element={user ? <Navigate to={user.role === 'admin' ? '/admin' : '/surveys'} replace /> : <RegisterPage />} />
      <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
        <Route path="/admin" element={<ProtectedRoute role="admin"><Suspense fallback={<Loading />}><AdminDashboard /></Suspense></ProtectedRoute>} />
        <Route path="/admin/surveys" element={<ProtectedRoute role="admin"><SurveyListPage /></ProtectedRoute>} />
        <Route path="/admin/surveys/new" element={<ProtectedRoute role="admin"><SurveyEditorPage /></ProtectedRoute>} />
        <Route path="/admin/templates" element={<ProtectedRoute role="admin"><SurveyTemplatesPage /></ProtectedRoute>} />
        <Route path="/admin/surveys/:id/edit" element={<ProtectedRoute role="admin"><SurveyEditorPage /></ProtectedRoute>} />
        <Route path="/admin/surveys/:id/results" element={<ProtectedRoute role="admin"><Suspense fallback={<Loading />}><ResultsPage /></Suspense></ProtectedRoute>} />
        <Route path="/surveys" element={<ProtectedRoute role="respondent"><AvailableSurveysPage /></ProtectedRoute>} />
        <Route path="/surveys/:id" element={<ProtectedRoute role="respondent"><TakeSurveyPage /></ProtectedRoute>} />
        <Route path="/surveys/:id/success" element={<ProtectedRoute role="respondent"><SubmissionSuccessPage /></ProtectedRoute>} />
      </Route>
      <Route path="/" element={<Navigate to={user ? (user.role === 'admin' ? '/admin' : '/surveys') : '/login'} replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
