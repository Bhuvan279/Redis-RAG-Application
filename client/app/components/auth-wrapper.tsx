'use client';

import React from 'react';
import { SignedOut, SignedIn, SignUpButton } from '@clerk/nextjs';
import { useGuestMode } from './guest-mode-provider';

interface AuthWrapperProps {
  children: React.ReactNode;
}

const AuthWrapper: React.FC<AuthWrapperProps> = ({ children }) => {
  const { isGuestMode, setGuestMode } = useGuestMode();

  const handleGuestLogin = () => {
    setGuestMode(true);
  };

  // If user is in guest mode, show the app
  if (isGuestMode) {
    return <>{children}</>;
  }

  return (
    <>
      {/* Show login options when not signed in and not in guest mode */}
      <SignedOut>
        <div className="flex flex-col items-center justify-center min-h-screen gap-6 bg-gray-50">
          <div className="bg-white p-8 rounded-lg shadow-lg max-w-md w-full mx-4">
            <h1 className="text-3xl font-bold text-center mb-2">PDF RAG Chat</h1>
            <p className="text-gray-600 text-center mb-6">
              Upload PDFs and chat with them using AI
            </p>
            
            <div className="space-y-3">
              <SignUpButton mode="modal">
                <button className="w-full bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-medium transition-colors">
                  Sign Up / Sign In
                </button>
              </SignUpButton>
              
              <button 
                onClick={handleGuestLogin}
                className="w-full bg-gray-600 hover:bg-gray-700 text-white px-6 py-3 rounded-lg font-medium transition-colors"
              >
                Continue as Guest
              </button>
            </div>
            
            <p className="text-xs text-gray-500 text-center mt-4">
              Guest mode: Your session won't be saved
            </p>
          </div>
        </div>
      </SignedOut>
      
      {/* Show app when signed in */}
      <SignedIn>
        {children}
      </SignedIn>
    </>
  );
};

export default AuthWrapper;