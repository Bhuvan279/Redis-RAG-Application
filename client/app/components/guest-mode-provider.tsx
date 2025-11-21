'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';

interface GuestModeContextType {
  isGuestMode: boolean;
  setGuestMode: (isGuest: boolean) => void;
}

const GuestModeContext = createContext<GuestModeContextType | undefined>(undefined);

export const useGuestMode = () => {
  const context = useContext(GuestModeContext);
  if (context === undefined) {
    throw new Error('useGuestMode must be used within a GuestModeProvider');
  }
  return context;
};

interface GuestModeProviderProps {
  children: React.ReactNode;
}

const GuestModeProvider: React.FC<GuestModeProviderProps> = ({ children }) => {
  const [isGuestMode, setIsGuestMode] = useState(false);

  const setGuestMode = (isGuest: boolean) => {
    setIsGuestMode(isGuest);
    // Optional: persist guest mode in localStorage
    if (isGuest) {
      localStorage.setItem('guestMode', 'true');
    } else {
      localStorage.removeItem('guestMode');
    }
  };

  // Check for existing guest session on mount
  useEffect(() => {
    const savedGuestMode = localStorage.getItem('guestMode');
    if (savedGuestMode === 'true') {
      setIsGuestMode(true);
    }
  }, []);

  return (
    <GuestModeContext.Provider value={{ isGuestMode, setGuestMode }}>
      {children}
    </GuestModeContext.Provider>
  );
};

export default GuestModeProvider;