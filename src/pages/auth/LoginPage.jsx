import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { USER_ROLES } from '../../models/schema.js';
import { LandingPage } from '../public/LandingPage';

/**
 * LoginPage renders the NagarMitra AI Home Page with the Sign In modal
 * open in the foreground, with the background darkened and blurred.
 * If the user is already authenticated, redirects them to their role-appropriate dashboard.
 */
export const LoginPage = () => {
  const { isAuthenticated, role, loading } = useAuth();
  const location = useLocation();
  const from = location.state?.from?.pathname;

  if (!loading && isAuthenticated) {
    let defaultDest = '/citizen';
    if (role === USER_ROLES.SUPER_ADMIN || role === USER_ROLES.DEPARTMENT_ADMIN) {
      defaultDest = '/admin';
    } else if (role === USER_ROLES.OFFICER) {
      defaultDest = '/officer';
    }
    const destination = (from && from !== '/' && from !== '/login') ? from : defaultDest;
    return <Navigate to={destination} replace />;
  }

  return <LandingPage initialAuthModal="login" />;
};

export default LoginPage;
