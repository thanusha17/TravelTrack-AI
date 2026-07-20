import React from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import Login from './pages/Login.jsx'
import Signup from './pages/Signup.jsx'
import Journeys from './pages/Journeys.jsx'
import JourneyDetail from './pages/JourneyDetail.jsx'
import JourneyAnalytics from './pages/JourneyAnalytics.jsx'
import { AuthProvider, useAuth } from './context/AuthContext.jsx'

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b0f19] flex items-center justify-center text-white">
        <div className="text-center">
          <div className="w-8 h-8 border-4 border-brand-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-400 text-sm">Verifying session...</p>
        </div>
      </div>
    )
  }
  if (!user) {
    return <Navigate to="/login" replace />
  }
  return children
}

function PublicRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b0f19] flex items-center justify-center text-white">
        <div className="text-center">
          <div className="w-8 h-8 border-4 border-brand-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-400 text-sm">Verifying session...</p>
        </div>
      </div>
    )
  }
  if (user) {
    return <Navigate to="/journeys" replace />
  }
  return children
}

export default function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          {/* Default route redirects to Login page */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          
          <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/signup" element={<PublicRoute><Signup /></PublicRoute>} />
          
          <Route path="/journeys" element={<ProtectedRoute><Journeys /></ProtectedRoute>} />
          <Route path="/journeys/:id" element={<ProtectedRoute><JourneyDetail /></ProtectedRoute>} />
          <Route path="/journeys/:id/analytics" element={<ProtectedRoute><JourneyAnalytics /></ProtectedRoute>} />

          {/* Fallback route */}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Router>
    </AuthProvider>
  )
}
