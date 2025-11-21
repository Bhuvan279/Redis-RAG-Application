'use client';
import * as React from 'react';
import { Upload } from 'lucide-react';
import { useGuestMode } from './guest-mode-provider';
import { useUser } from '@clerk/nextjs';

const FileUploadComponent: React.FC = () => {
  const { isGuestMode } = useGuestMode();
  const { user } = useUser();
  const [uploadStatus, setUploadStatus] = React.useState<string>('');

  // Generate a unique guest ID that persists during the session
  const [guestId] = React.useState(() => {
    if (typeof window !== 'undefined') {
      let id = localStorage.getItem('guestId');
      if (!id) {
        id = `temp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        localStorage.setItem('guestId', id);
      }
      return id;
    }
    return `temp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  });

  const handleFileUploadButtonClick = () => {
    const el = document.createElement('input');
    el.setAttribute('type', 'file');
    el.setAttribute('accept', 'application/pdf');
    el.addEventListener('change', async () => {
      if (el.files && el.files.length > 0) {
        const file = el.files.item(0);
        if (file) {
          setUploadStatus('Uploading...');
          try {
            const formData = new FormData();
            formData.append('pdf', file);
            // Add user context
            if (isGuestMode) {
              formData.append('userId', guestId);
              formData.append('isGuest', 'true');
            } else {
              formData.append('userId', user?.id || 'unknown');
              formData.append('isGuest', 'false');
            }
            const response = await fetch('https://backend.quillai.xyz/upload/pdf', {
              method: 'POST',
              body: formData,
            });
            if (response.ok) {
              setUploadStatus('File uploaded successfully!');
              setTimeout(() => setUploadStatus(''), 3000);
            } else {
              setUploadStatus('Upload failed. Please try again.');
              setTimeout(() => setUploadStatus(''), 3000);
            }
          } catch (error) {
            console.error('Upload error:', error);
            setUploadStatus('Upload failed. Please try again.');
            setTimeout(() => setUploadStatus(''), 3000);
          }
        }
      }
    });
    el.click();
  };

  return (
    <div 
    onClick={handleFileUploadButtonClick}
    className="bg-slate-900 text-white shadow-2xl flex justify-center items-center p-4 sm:p-6 rounded-lg border-white border-2 flex-col gap-3 sm:gap-4 w-full max-w-sm mx-auto cursor-pointer hover:opacity-80 transition-opacity"
  >
    <div className="flex justify-center items-center flex-col text-center">
      <h3 className="text-base sm:text-lg font-semibold mb-2">Upload PDF File</h3>
      <Upload size={28} className="sm:w-8 sm:h-8" />
    </div>
    {isGuestMode && (
      <div className="text-xs text-yellow-300 text-center px-2 pointer-events-none">
        <p>⚠️ Guest Mode</p>
        <p className="mt-1">Files will be processed in temporary storage</p>
      </div>
    )}
    {uploadStatus && (
      <div className={`text-xs sm:text-sm text-center px-2 pointer-events-none ${
        uploadStatus.includes('successfully') ? 'text-green-400' :
        uploadStatus.includes('failed') ? 'text-red-400' : 'text-blue-400'
      }`}>
        {uploadStatus}
      </div>
    )}
  </div>
  );
};

export default FileUploadComponent;