import React from 'react';
import { LandingPage } from '../public/LandingPage';

/**
 * RegisterPage renders the NagarMitra AI Home Page with the Register modal
 * open in the foreground, with the background darkened and blurred.
 */
export const RegisterPage = () => {
  return <LandingPage initialAuthModal="register" />;
};

export default RegisterPage;
