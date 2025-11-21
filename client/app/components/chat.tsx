'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import * as React from 'react';
import { SignedIn, UserButton, useUser } from '@clerk/nextjs';
import { useGuestMode } from './guest-mode-provider';

type Role = 'assistant' | 'user';

interface Doc {
  pageContent?: string;
  metadata?: {
    loc?: { pageNumber?: number };
    source?: string;
  };
}

interface IMessage {
  role: Role;
  content?: string;
  documents?: Doc[];
}

const ChatComponent: React.FC = () => {
  const { isGuestMode, setGuestMode } = useGuestMode();
  const { user } = useUser();
  const [message, setMessage] = React.useState('');
  const [messages, setMessages] = React.useState<IMessage[]>([]);
  const [isSending, setIsSending] = React.useState(false);
  const listRef = React.useRef<HTMLDivElement>(null);

  // Get the same guest ID used in file upload
  const [guestId] = React.useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('guestId') || `temp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }
    return `temp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  });

  React.useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const send = async () => {
    const trimmed = message.trim();
    if (!trimmed || isSending) return;

    setIsSending(true);
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }])
    setMessage('');

    try {
      // Get user context
      const userId = isGuestMode ? guestId : (user?.id || 'unknown');
      const isGuestParam = isGuestMode ? 'true' : 'false';
      
      const url = `https://backend.quillai.xyz/chat?message=${encodeURIComponent(trimmed)}&userId=${encodeURIComponent(userId)}&isGuest=${isGuestParam}`;
      const res = await fetch(url);
      const data = await res.json();

      if (data.error) {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: data.message || data.error },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: data?.message ?? '(no response)',
            documents: data?.docs ?? [],
          },
        ]);
      }
    } catch (error) {
      console.error('Chat error:', error);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: 'Sorry — something went wrong fetching the reply.' },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const onKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const handleGuestSignOut = () => {
    setGuestMode(false);
    setMessages([]);
    setMessage('');
    // Clear guest ID when signing out
    localStorage.removeItem('guestId');
  };

  return (
    <div className="flex h-[100dvh] w-full flex-col">
      {/* Header with logout */}
      <div className="border-b px-3 sm:px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <div className="text-base sm:text-lg font-semibold truncate">PDF RAG Chat</div>
          
          {/* Authenticated user */}
          <SignedIn>
            <div className="flex items-center gap-2 sm:gap-3">
              <span className="text-xs sm:text-sm text-gray-600 hidden sm:block">
                User: {user?.firstName || user?.emailAddresses?.[0]?.emailAddress || 'Unknown'}
              </span>
              <UserButton afterSignOutUrl="/" />
            </div>
          </SignedIn>
          
          {/* Guest user */}
          {isGuestMode && (
            <div className="flex items-center gap-2 sm:gap-3">
              <span className="text-xs text-gray-500 hidden md:block">ID: {guestId}</span>
              <span className="text-xs sm:text-sm text-gray-600 bg-yellow-100 px-2 py-1 rounded">
                Guest
              </span>
              <button
                onClick={handleGuestSignOut}
                className="rounded-md border border-gray-300 px-2 sm:px-3 py-1 text-xs sm:text-sm hover:bg-gray-100 transition-colors"
              >
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Messages */}
      <div ref={listRef} className="flex-1 overflow-y-auto px-2 sm:px-3 py-4">
        <div className="mx-auto flex max-w-3xl flex-col gap-3">
          {messages.length === 0 && (
            <div className="text-center text-gray-500 mt-8 px-4">
              <div>
                <p className="text-sm sm:text-base">Welcome{isGuestMode ? ', Guest' : ''}! Upload a PDF and start chatting.</p>
                {isGuestMode && (
                  <p className="text-xs sm:text-sm mt-2 text-yellow-600">
                    🔒 Your data is isolated and will be automatically cleaned up.
                  </p>
                )}
              </div>
            </div>
          )}
          
          {messages.map((m, i) => {
            const isUser = m.role === 'user';
            return (
              <div key={i} className={`flex w-full ${isUser ? 'justify-start' : 'justify-end'}`}>
                <div
                  className={[
                    'max-w-[90%] sm:max-w-[85%] rounded-2xl px-3 sm:px-4 py-2 text-sm shadow-sm',
                    isUser
                      ? 'bg-muted text-foreground rounded-tl-sm'
                      : 'bg-primary text-primary-foreground rounded-tr-sm',
                  ].join(' ')}
                >
                  <div className="whitespace-pre-wrap leading-relaxed break-words">
                    {m.content ?? ''}
                  </div>
                </div>
              </div>
            );
          })}

          {isSending && (
            <div className="flex w-full justify-end">
              <div className="max-w-[90%] sm:max-w-[85%] rounded-2xl rounded-tr-sm bg-primary px-3 sm:px-4 py-2 text-sm text-primary-foreground opacity-80">
                Thinking…
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Composer */}
      <div className="border-t bg-background px-2 sm:px-3 py-3 flex-shrink-0">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <Input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Ask about your PDF…"
            className="text-sm sm:text-base flex-1"
          />
          <Button onClick={send} disabled={!message.trim() || isSending} className="text-sm sm:text-base px-3 sm:px-4 flex-shrink-0">
            {isSending ? 'Sending…' : 'Send'}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ChatComponent;