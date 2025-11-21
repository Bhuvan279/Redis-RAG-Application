import FileUploadComponent from './components/file-upload';
import ChatComponent from './components/chat';

export default function Home() {
  return (
    <div className="h-screen w-screen flex flex-col lg:flex-row overflow-hidden">
      {/* Upload Section - Top on mobile, Left on desktop */}
      <div className="w-full lg:w-[30vw] lg:h-screen p-4 flex justify-center items-center lg:border-r-2 border-b-2 lg:border-b-0 flex-shrink-0">
        <FileUploadComponent />
      </div>
      
      {/* Chat Section - Bottom on mobile (takes remaining space), Right on desktop */}
      <div className="flex-1 lg:w-[70vw] lg:h-screen lg:border-l-2 min-h-0">
        <ChatComponent />
      </div>
    </div>
  );
}