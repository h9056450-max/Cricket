/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCricket } from '../CricketContext';
import { 
  Lock, ShieldAlert, KeyRound, ArrowRight, RefreshCw, 
  Mail, CheckCircle2, ArrowLeft, Check, Eye, EyeOff, UserPlus, User
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

type AuthStep = 'login' | 'signup' | 'forgot';

function FirebaseAuthSetupGuide() {
  const projectId = 'cricket-live-scoring';
  return (
    <div className="p-4 bg-slate-950 border border-red-900/40 rounded-xl text-slate-300 text-xs space-y-3.5 shadow-inner">
      <div className="flex items-start gap-2.5 text-red-400 font-semibold border-b border-slate-800/60 pb-2">
        <ShieldAlert className="w-5 h-5 shrink-0 text-red-500" />
        <div>
          <h3 className="text-[13px] tracking-tight">Firebase Authentication Setup Required</h3>
          <p className="text-[10px] text-slate-400 font-normal mt-0.5">Email/Password authentication provider is currently disabled on your project.</p>
        </div>
      </div>
      
      <div className="space-y-2 text-[11px] text-slate-300 leading-relaxed font-sans">
        <p className="font-medium text-slate-400">Please enable Email/Password login by following these simple steps:</p>
        <ol className="list-decimal pl-4.5 space-y-1.5 text-slate-400">
          <li>
            Open the <a href={`https://console.firebase.google.com/u/0/project/${projectId}/authentication/providers`} target="_blank" rel="noopener noreferrer" className="text-emerald-400 hover:underline inline-flex items-center gap-0.5 font-semibold">Firebase Console <ArrowRight className="w-3 h-3 rotate-[-45deg] inline" /></a>
          </li>
          <li>In the left sidebar menu, click on <strong className="text-slate-200">Authentication</strong></li>
          <li>Select the <strong className="text-slate-200">Sign-in method</strong> tab at the top</li>
          <li>Click <strong className="text-slate-200">Add new provider</strong> and choose <strong className="text-emerald-400">Email/Password</strong></li>
          <li>Toggle <strong className="text-emerald-400">Enable</strong> (first switch) and click <strong className="text-slate-200 font-bold bg-slate-800 px-1.5 py-0.5 rounded text-[10px]">Save</strong></li>
        </ol>
      </div>

      <div className="pt-2">
        <a 
          href={`https://console.firebase.google.com/u/0/project/${projectId}/authentication/providers`} 
          target="_blank" 
          rel="noopener noreferrer"
          className="w-full bg-red-950/40 hover:bg-red-900/30 border border-red-900/60 text-red-300 font-semibold text-[10px] uppercase tracking-wider py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-all shadow"
        >
          Go to Authentication Settings ↗
        </a>
      </div>
    </div>
  );
}

export default function Login() {
  const { login, signup, sendPasswordReset, isAuthenticated, loadingAuth } = useCricket();
  const navigate = useNavigate();

  // Navigation states
  const [step, setStep] = useState<AuthStep>('login');
  
  // Login form fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Signup form fields
  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirm, setSignupConfirm] = useState('');

  // Forgot Password field
  const [resetEmail, setResetEmail] = useState('');

  // Password visibility
  const [showPassword, setShowPassword] = useState(false);

  // Status indicators
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isAuthenticated && !loadingAuth) {
      navigate('/');
    }
  }, [isAuthenticated, loadingAuth, navigate]);

  // Sanitize email: trim, remove zero-width spaces/hidden Unicode characters, lowercase
  const sanitizeEmail = (email: string): string => {
    if (!email) return '';
    return email
      .replace(/[\u200B-\u200D\uFEFF\u00A0\u200E\u200F\u202A-\u202E\s]/g, '') // Remove all spacing, zero-width, and control/invisible Unicode characters globally
      .trim()
      .toLowerCase();
  };

  // Email format validator
  const isValidEmail = (email: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  // Handle Sign In
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const cleanedEmail = sanitizeEmail(loginEmail);
    // Sync state visual representation with sanitized value
    setLoginEmail(cleanedEmail);

    if (!cleanedEmail || !loginPassword) {
      setError('Please fill in all email and password fields.');
      return;
    }

    if (!isValidEmail(cleanedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);

    try {
      // 1. Attempt to sign in
      await login(cleanedEmail, loginPassword);
      setSuccess('Welcome back!');
      setTimeout(() => {
        navigate('/');
      }, 1000);
    } catch (err: any) {
      console.error("Login attempt failed, checking if account exists:", err);
      
      // 2. If user is not found or credential invalid, attempt automatic sign up
      if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
        try {
          // Extract a friendly name from email prefix
          const emailPrefix = cleanedEmail.split('@')[0];
          const defaultFullName = emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1);
          
          await signup(cleanedEmail, loginPassword, defaultFullName);
          setSuccess('Account created successfully!');
          setTimeout(() => {
            navigate('/');
          }, 1000);
        } catch (signupErr: any) {
          console.error("Automatic signup error:", signupErr);
          if (signupErr.code === 'auth/operation-not-allowed') {
            setError('Email/Password sign-in is disabled. Please enable "Email/Password" in your Firebase Console -> Authentication -> Sign-in method.');
          } else if (signupErr.code === 'auth/email-already-in-use') {
            // It means the email was actually in use, so the original error was indeed a wrong password
            setError('Incorrect password. Please verify your credentials.');
          } else {
            // Display Firebase error messages for weak password, invalid format, etc.
            setError(signupErr?.message || 'Authentication failed. Please check your credentials.');
          }
        }
      } else if (err.code === 'auth/wrong-password') {
        setError('Incorrect password. Please verify your credentials.');
      } else if (err.code === 'auth/operation-not-allowed') {
        setError('Email/Password sign-in is disabled. Please enable "Email/Password" in your Firebase Console -> Authentication -> Sign-in method.');
      } else {
        setError(err?.message || 'Login failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Handle Sign Up
  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const cleanedEmail = sanitizeEmail(signupEmail);
    setSignupEmail(cleanedEmail);

    if (!signupName || !cleanedEmail || !signupPassword || !signupConfirm) {
      setError('All fields are required for registration.');
      return;
    }

    if (!isValidEmail(cleanedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (signupPassword.length < 8) {
      setError('Password must contain at least 8 characters.');
      return;
    }

    if (signupPassword !== signupConfirm) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);

    try {
      await signup(cleanedEmail, signupPassword, signupName.trim());
      setSuccess('Account created successfully! Welcome to Cricket Scorer.');
      setTimeout(() => {
        navigate('/');
      }, 1500);
    } catch (err: any) {
      console.error("Signup error:", err);
      if (err.code === 'auth/operation-not-allowed') {
        setError('Email/Password sign-in is disabled. Please enable "Email/Password" in your Firebase Console -> Authentication -> Sign-in method.');
      } else if (err.code === 'auth/email-already-in-use') {
        setError('An account with this email address already exists.');
      } else {
        setError(err?.message || 'Failed to register account. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Handle Password Reset Request
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const cleanedEmail = sanitizeEmail(resetEmail);
    setResetEmail(cleanedEmail);

    if (!cleanedEmail) {
      setError('Please enter your registered email address.');
      return;
    }

    if (!isValidEmail(cleanedEmail)) {
      setError('Please enter a valid email format.');
      return;
    }

    setLoading(true);

    try {
      await sendPasswordReset(cleanedEmail);
      setSuccess('Password reset link has been sent to your registered email.');
    } catch (err: any) {
      console.error("Forgot password error:", err);
      setError(err?.message || 'Failed to dispatch password reset. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Switch steps cleanly
  const switchStep = (newStep: AuthStep) => {
    setError('');
    setSuccess('');
    setStep(newStep);
  };

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-100">
        <RefreshCw className="w-8 h-8 animate-spin text-emerald-500 mb-2" />
        <p className="text-xs uppercase tracking-widest font-mono text-slate-400">Verifying secure terminal session...</p>
      </div>
    );
  }

  return (
    <div id="login-page" className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center items-center p-4 font-sans relative overflow-hidden">
      
      {/* Decorative background grid and ambient lighting */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#0f172a_1px,transparent_1px),linear-gradient(to_bottom,#0f172a_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_50%,#000_70%,transparent_100%)] opacity-20"></div>
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-emerald-500/10 rounded-full blur-[128px] pointer-events-none"></div>

      {/* Corporate branding */}
      <motion.div 
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col items-center mb-6 text-center relative z-10"
      >
        <span className="text-[10px] uppercase tracking-widest text-emerald-500 font-bold mb-2">CRICKET SCORING SYSTEM</span>
        <h1 className="text-3xl font-black italic tracking-tighter text-white flex items-center gap-3">
          SCORER <span className="text-slate-500 text-lg not-italic font-medium">LIVE</span> PANEL
        </h1>
        <p className="text-slate-400 text-xs mt-2 font-mono uppercase tracking-widest">Authorized Terminals Only</p>
      </motion.div>

      {/* Main Container Card */}
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative z-10"
      >
        <AnimatePresence mode="wait">
          {/* STEP 1: LOGIN */}
          {step === 'login' && (
            <motion.form 
              key="login"
              id="form-login"
              initial={{ opacity: 0, x: -15 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 15 }}
              transition={{ duration: 0.15 }}
              onSubmit={handleLoginSubmit} 
              className="space-y-5"
            >
              <div className="space-y-1.5 border-b border-slate-800 pb-3">
                <h2 className="text-lg font-bold flex items-center gap-2 tracking-tight">
                  <Lock className="w-4 h-4 text-emerald-500" /> Sign In
                </h2>
                <p className="text-[11px] text-slate-400 uppercase tracking-wider">Access live scorecards and match configurations.</p>
              </div>

              {error && (
                error.includes('Email/Password sign-in') ? (
                  <FirebaseAuthSetupGuide />
                ) : (
                  <div id="error-login" className="p-3.5 bg-red-950/30 border border-red-900/50 rounded-xl text-red-400 text-xs flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )
              )}

              {success && (
                <div className="p-3.5 bg-emerald-950/30 border border-emerald-900/50 rounded-xl text-emerald-400 text-xs flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{success}</span>
                </div>
              )}

              <div className="space-y-4">
                <div className="space-y-2">
                  <label htmlFor="login-email" className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Email Address</label>
                  <input
                    id="login-email"
                    name="email"
                    autoComplete="username email"
                    type="email"
                    placeholder="name@domain.com"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-slate-100 placeholder-slate-700 text-sm focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                    required
                    disabled={loading}
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <label htmlFor="login-password" className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Password</label>
                    <button
                      id="btn-goto-forgot"
                      type="button"
                      onClick={() => switchStep('forgot')}
                      className="text-[10px] uppercase tracking-wider text-emerald-400 hover:text-emerald-300 transition-colors font-bold cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      name="password"
                      autoComplete="current-password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Enter password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-slate-100 placeholder-slate-700 text-sm focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all pr-10"
                      required
                      disabled={loading}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-3.5 text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <button
                id="btn-login-submit"
                type="submit"
                disabled={loading}
                className="w-full bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold text-xs uppercase tracking-widest py-3 px-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50 shadow-lg"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> Unlocking Terminal...
                  </>
                ) : (
                  <>
                    Unlock Terminal <ArrowRight className="w-4 h-4 text-emerald-100" />
                  </>
                )}
              </button>

              <div className="pt-4 border-t border-slate-800 flex items-center justify-center gap-2 text-xs">
                <span className="text-slate-400">Need a terminal account?</span>
                <button
                  id="btn-goto-signup"
                  type="button"
                  onClick={() => switchStep('signup')}
                  className="text-emerald-400 hover:text-emerald-300 font-bold transition-colors cursor-pointer"
                >
                  Create Account
                </button>
              </div>
            </motion.form>
          )}

          {/* STEP 2: SIGN UP */}
          {step === 'signup' && (
            <motion.form 
              key="signup"
              id="form-signup"
              initial={{ opacity: 0, x: 15 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -15 }}
              transition={{ duration: 0.15 }}
              onSubmit={handleSignupSubmit}
              className="space-y-4"
            >
              <div className="space-y-1.5 border-b border-slate-800 pb-3">
                <button
                  type="button"
                  onClick={() => switchStep('login')}
                  className="text-xs text-slate-400 hover:text-slate-200 transition-colors flex items-center gap-1 uppercase tracking-wider font-bold mb-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-emerald-500" /> Back to Login
                </button>
                <h2 className="text-lg font-bold flex items-center gap-2 tracking-tight">
                  <UserPlus className="w-4 h-4 text-emerald-500" /> Register Scorer
                </h2>
                <p className="text-[11px] text-slate-400 uppercase tracking-wider">Create a secure scorer profile.</p>
              </div>

              {error && (
                error.includes('Email/Password sign-in') ? (
                  <FirebaseAuthSetupGuide />
                ) : (
                  <div id="error-signup" className="p-3.5 bg-red-950/30 border border-red-900/50 rounded-xl text-red-400 text-xs flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )
              )}

              {success && (
                <div className="p-3.5 bg-emerald-950/20 border border-emerald-900/40 rounded-xl text-emerald-400 text-xs flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{success}</span>
                </div>
              )}

              <div className="space-y-3">
                <div className="space-y-1">
                  <label htmlFor="signup-name" className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Full Name</label>
                  <input
                    id="signup-name"
                    name="name"
                    autoComplete="name"
                    type="text"
                    placeholder="John Doe"
                    value={signupName}
                    onChange={(e) => setSignupName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-100 placeholder-slate-700 text-sm focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                    required
                    disabled={loading}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="signup-email" className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Email Address</label>
                  <input
                    id="signup-email"
                    name="email"
                    autoComplete="email"
                    type="email"
                    placeholder="john@domain.com"
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-100 placeholder-slate-700 text-sm focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                    required
                    disabled={loading}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="signup-password" className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Password (Min 8 characters)</label>
                  <input
                    id="signup-password"
                    name="new-password"
                    autoComplete="new-password"
                    type="password"
                    placeholder="At least 8 characters"
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-100 placeholder-slate-700 text-sm focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                    required
                    disabled={loading}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="signup-confirm" className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Confirm Password</label>
                  <input
                    id="signup-confirm"
                    name="confirm-password"
                    autoComplete="new-password"
                    type="password"
                    placeholder="Re-enter your password"
                    value={signupConfirm}
                    onChange={(e) => setSignupConfirm(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-100 placeholder-slate-700 text-sm focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                    required
                    disabled={loading}
                  />
                </div>
              </div>

              <button
                id="btn-signup-submit"
                type="submit"
                disabled={loading}
                className="w-full bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold text-xs uppercase tracking-widest py-3 px-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> Creating Profile...
                  </>
                ) : (
                  <>
                    Create Terminal Profile <ArrowRight className="w-4 h-4 text-emerald-100" />
                  </>
                )}
              </button>
            </motion.form>
          )}

          {/* STEP 3: FORGOT PASSWORD */}
          {step === 'forgot' && (
            <motion.form 
              key="forgot"
              id="form-forgot"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.15 }}
              onSubmit={handleForgotSubmit}
              className="space-y-5"
            >
              <div className="space-y-1.5 border-b border-slate-800 pb-3">
                <button
                  id="btn-forgot-back-to-login"
                  type="button"
                  onClick={() => switchStep('login')}
                  className="text-xs text-slate-400 hover:text-slate-200 transition-colors flex items-center gap-1 uppercase tracking-wider font-bold mb-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-emerald-500" /> Back to Login
                </button>
                <h2 className="text-lg font-bold flex items-center gap-2 tracking-tight">
                  <Mail className="w-4 h-4 text-emerald-400" /> Forgot Password
                </h2>
                <p className="text-[11px] text-slate-400 uppercase tracking-wider">Secure system password reset service.</p>
              </div>

              {error && (
                <div id="error-forgot" className="p-3.5 bg-red-950/30 border border-red-900/50 rounded-xl text-red-400 text-xs flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {success && (
                <div id="success-forgot" className="p-3.5 bg-emerald-950/20 border border-emerald-900/40 rounded-xl text-emerald-400 text-xs flex items-center gap-2 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                  <span>{success}</span>
                </div>
              )}

              {!success && (
                <>
                  <div className="space-y-2">
                    <label htmlFor="forgot-email" className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Registered Email Address</label>
                    <input
                      id="forgot-email"
                      name="email"
                      autoComplete="email"
                      type="email"
                      placeholder="name@domain.com"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-slate-100 placeholder-slate-700 text-sm focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                      required
                      disabled={loading}
                    />
                  </div>

                  <button
                    id="btn-forgot-submit"
                    type="submit"
                    disabled={loading}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold text-xs uppercase tracking-widest py-3 px-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    {loading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" /> Sending Reset Link...
                      </>
                    ) : (
                      <>
                        Send Password Reset Email <ArrowRight className="w-4 h-4 text-emerald-100" />
                      </>
                    )}
                  </button>
                </>
              )}
            </motion.form>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
