import React, { useState, useEffect, useRef } from 'react';
import { Upload, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, BookOpen, RotateCw, Library, Trash2, Clock, Type, HardDrive, Database } from 'lucide-react';

export default function PDFViewer() {
  const [view, setView] = useState('library');
  const [pdfLibrary, setPdfLibrary] = useState([]);
  const [currentPdf, setCurrentPdf] = useState(null);
  const [pdfUrl, setPdfUrl] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [lastSavedPage, setLastSavedPage] = useState(null);
  const [showWelcomeBack, setShowWelcomeBack] = useState(false);
  const [pdfDoc, setPdfDoc] = useState(null);
  const canvasRef = useRef(null);
  const [isLoading, setIsLoading] = useState(false);
  const fileInputRef = useRef(null);
  const [dbReady, setDbReady] = useState(false);
  const [storageInfo, setStorageInfo] = useState({ used: 0, available: 0 });
  const dbRef = useRef(null);

  // Initialize IndexedDB
  const initDB = () => {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('PDFLibraryDB', 1);
      
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        dbRef.current = request.result;
        resolve(request.result);
      };
      
      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        
        // Create object stores (like tables)
        if (!db.objectStoreNames.contains('pdfs')) {
          const pdfStore = db.createObjectStore('pdfs', { keyPath: 'id' });
          pdfStore.createIndex('name', 'name', { unique: false });
          pdfStore.createIndex('lastRead', 'lastRead', { unique: false });
        }
        
        if (!db.objectStoreNames.contains('progress')) {
          db.createObjectStore('progress', { keyPath: 'pdfId' });
        }
      };
    });
  };

  // Load PDF.js library and initialize DB
  useEffect(() => {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    script.async = true;
    script.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    };
    document.body.appendChild(script);
    
    // Initialize IndexedDB
    initDB().then(() => {
      setDbReady(true);
      loadLibrary();
      updateStorageInfo();
    }).catch(err => {
      console.error('Failed to initialize IndexedDB:', err);
      alert('Failed to initialize database. Your browser may not support IndexedDB.');
    });
  }, []);

  // Get storage usage information
  const updateStorageInfo = async () => {
    if (navigator.storage && navigator.storage.estimate) {
      const estimate = await navigator.storage.estimate();
      setStorageInfo({
        used: estimate.usage || 0,
        available: estimate.quota || 0
      });
    }
  };

  // Load all PDFs from IndexedDB
  const loadLibrary = () => {
    if (!dbRef.current) return;
    
    const transaction = dbRef.current.transaction(['pdfs'], 'readonly');
    const store = transaction.objectStore('pdfs');
    const request = store.getAll();
    
    request.onsuccess = () => {
      setPdfLibrary(request.result || []);
    };
  };

  // Save PDF to IndexedDB
  const saveToLibrary = async (file, blob) => {
    if (!dbRef.current) return;
    
    const newEntry = {
      id: Date.now(),
      name: file.name,
      size: file.size,
      addedDate: Date.now(),
      lastRead: Date.now(),
      blob: blob // Store as Blob (more efficient than base64)
    };
    
    const transaction = dbRef.current.transaction(['pdfs'], 'readwrite');
    const store = transaction.objectStore('pdfs');
    const request = store.add(newEntry);
    
    request.onsuccess = () => {
      loadLibrary();
      updateStorageInfo();
    };
    
    request.onerror = () => {
      console.error('Failed to save PDF:', request.error);
      alert('Failed to save PDF. Storage might be full.');
    };
  };

  // Delete PDF from IndexedDB
  const deleteFromLibrary = async (id) => {
    if (!dbRef.current) return;
    
    const transaction = dbRef.current.transaction(['pdfs', 'progress'], 'readwrite');
    
    // Delete PDF
    const pdfStore = transaction.objectStore('pdfs');
    pdfStore.delete(id);
    
    // Delete progress
    const progressStore = transaction.objectStore('progress');
    progressStore.delete(id);
    
    transaction.oncomplete = () => {
      loadLibrary();
      updateStorageInfo();
    };
  };

  // Update last read time
  const updateLastRead = (id) => {
    if (!dbRef.current) return;
    
    const transaction = dbRef.current.transaction(['pdfs'], 'readwrite');
    const store = transaction.objectStore('pdfs');
    const getRequest = store.get(id);
    
    getRequest.onsuccess = () => {
      const pdf = getRequest.result;
      if (pdf) {
        pdf.lastRead = Date.now();
        store.put(pdf);
      }
    };
  };

  // Save page progress to IndexedDB
  const saveProgress = (pdfId, page) => {
    if (!dbRef.current) return;
    
    const transaction = dbRef.current.transaction(['progress'], 'readwrite');
    const store = transaction.objectStore('progress');
    
    const progressData = {
      pdfId: pdfId,
      page: page,
      timestamp: Date.now()
    };
    
    store.put(progressData);
  };

  // Load saved progress
  const loadSavedProgress = (pdfId) => {
    return new Promise((resolve) => {
      if (!dbRef.current) {
        resolve(1);
        return;
      }
      
      const transaction = dbRef.current.transaction(['progress'], 'readonly');
      const store = transaction.objectStore('progress');
      const request = store.get(pdfId);
      
      request.onsuccess = () => {
        const data = request.result;
        if (data && data.page > 1) {
          setLastSavedPage(data.page);
          setShowWelcomeBack(true);
          setTimeout(() => setShowWelcomeBack(false), 10000);
          resolve(data.page);
        } else {
          resolve(1);
        }
      };
      
      request.onerror = () => resolve(1);
    });
  };

  // Auto-save progress
  useEffect(() => {
    if (currentPdf && currentPage > 1) {
      saveProgress(currentPdf.id, currentPage);
    }
  }, [currentPage, currentPdf]);

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (file && file.type === 'application/pdf') {
      setIsLoading(true);
      
      // Convert to Blob
      const blob = new Blob([file], { type: 'application/pdf' });
      
      // Save to IndexedDB
      await saveToLibrary(file, blob);
      
      // Open the PDF
      const newPdf = {
        id: Date.now(),
        name: file.name,
        blob: blob
      };
      
      await openPdfFromLibrary(newPdf);
    }
  };

  const openPdfFromLibrary = async (pdfEntry) => {
    setCurrentPdf(pdfEntry);
    setIsLoading(true);
    setView('reader');
    
    // Update last read time
    updateLastRead(pdfEntry.id);
    
    // Load saved progress
    const savedPage = await loadSavedProgress(pdfEntry.id);
    
    // Create URL from Blob
    const url = URL.createObjectURL(pdfEntry.blob);
    setPdfUrl(url);
    
    // Load PDF
    const loadingTask = window.pdfjsLib.getDocument(url);
    const pdf = await loadingTask.promise;
    setPdfDoc(pdf);
    setTotalPages(pdf.numPages);
    setCurrentPage(savedPage);
    setIsLoading(false);
  };

  const renderPage = async (pageNumber) => {
    if (!pdfDoc || !canvasRef.current) return;
    
    const page = await pdfDoc.getPage(pageNumber);
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    
    const viewport = page.getViewport({ scale: zoom / 100, rotation });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    
    await page.render({
      canvasContext: context,
      viewport: viewport
    }).promise;
  };

  useEffect(() => {
    if (pdfDoc) {
      renderPage(currentPage);
    }
  }, [pdfDoc, currentPage, zoom, rotation]);

  const goToPage = (page) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page);
    }
  };

  const jumpToSavedPage = () => {
    if (lastSavedPage) {
      setCurrentPage(lastSavedPage);
      setShowWelcomeBack(false);
    }
  };

  const backToLibrary = () => {
    setView('library');
    setCurrentPdf(null);
    setPdfDoc(null);
    setCurrentPage(1);
    if (pdfUrl) {
      URL.revokeObjectURL(pdfUrl);
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  const formatDate = (timestamp) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffDays = Math.floor((now - date) / (1000 * 60 * 60 * 24));
    
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays} days ago`;
    return date.toLocaleDateString();
  };

  const getProgressForPdf = async (pdfId) => {
    return new Promise((resolve) => {
      if (!dbRef.current) {
        resolve(null);
        return;
      }
      
      const transaction = dbRef.current.transaction(['progress'], 'readonly');
      const store = transaction.objectStore('progress');
      const request = store.get(pdfId);
      
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    });
  };

  // Get progress for all PDFs
  const [pdfProgress, setPdfProgress] = useState({});
  
  useEffect(() => {
    const loadAllProgress = async () => {
      const progressMap = {};
      for (const pdf of pdfLibrary) {
        const progress = await getProgressForPdf(pdf.id);
        if (progress) {
          progressMap[pdf.id] = progress;
        }
      }
      setPdfProgress(progressMap);
    };
    
    if (pdfLibrary.length > 0) {
      loadAllProgress();
    }
  }, [pdfLibrary]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 text-white">
      {/* Header */}
      <div className="bg-slate-800 border-b border-slate-700 p-4 shadow-lg">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Database className="text-indigo-400" size={32} />
            <div>
              <h1 className="text-2xl font-bold">PDF Library & Reader</h1>
              <p className="text-xs text-slate-400 flex items-center gap-2 mt-1">
                <HardDrive size={12} />
                Powered by IndexedDB • {formatFileSize(storageInfo.used)} used of {formatFileSize(storageInfo.available)}
              </p>
            </div>
          </div>
          {view === 'reader' && (
            <button
              onClick={backToLibrary}
              className="flex items-center gap-2 bg-slate-700 hover:bg-slate-600 px-4 py-2 rounded-lg transition-colors"
            >
              <Library size={18} />
              Back to Library
            </button>
          )}
        </div>
      </div>

      {/* Welcome Back Banner */}
      {showWelcomeBack && lastSavedPage && (
        <div className="fixed top-20 right-6 z-50 bg-gradient-to-r from-indigo-600 to-purple-600 text-white p-6 rounded-xl shadow-2xl max-w-sm animate-slide-in">
          <div className="flex items-start gap-3">
            <BookOpen className="flex-shrink-0 mt-1" size={24} />
            <div className="flex-1">
              <h3 className="font-bold text-lg mb-1">Welcome Back! 📖</h3>
              <p className="text-sm opacity-90 mb-3">
                You were reading page {lastSavedPage} last time
              </p>
              <div className="flex gap-2">
                <button
                  onClick={jumpToSavedPage}
                  className="bg-white text-indigo-600 px-4 py-2 rounded-lg font-semibold hover:bg-indigo-50 transition-colors text-sm"
                >
                  Jump to Page {lastSavedPage}
                </button>
                <button
                  onClick={() => setShowWelcomeBack(false)}
                  className="bg-white/20 px-4 py-2 rounded-lg hover:bg-white/30 transition-colors text-sm"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="max-w-7xl mx-auto p-6">
        {view === 'library' ? (
          /* Library View */
          <div>
            <div className="mb-6 flex items-center justify-between flex-wrap gap-4">
              <div>
                <h2 className="text-3xl font-bold mb-2">Your PDF Library</h2>
                <p className="text-slate-400">
                  {pdfLibrary.length} {pdfLibrary.length === 1 ? 'document' : 'documents'} saved
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={!dbReady}
                className="bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-600 disabled:cursor-not-allowed text-white px-6 py-3 rounded-lg font-semibold transition-colors inline-flex items-center gap-2"
              >
                <Upload size={20} />
                Add New PDF
              </button>
            </div>

            {/* IndexedDB Info Box */}
            <div className="bg-gradient-to-r from-indigo-600/20 to-purple-600/20 border border-indigo-500/30 rounded-xl p-4 mb-6">
              <div className="flex items-start gap-3">
                <Database className="text-indigo-400 flex-shrink-0 mt-1" size={24} />
                <div>
                  <h3 className="font-bold text-lg mb-2">IndexedDB Storage</h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                    <div>
                      <div className="text-slate-400">Storage Used</div>
                      <div className="font-semibold text-indigo-300">{formatFileSize(storageInfo.used)}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Available Space</div>
                      <div className="font-semibold text-green-300">{formatFileSize(storageInfo.available)}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Storage Type</div>
                      <div className="font-semibold text-purple-300">Browser Database</div>
                    </div>
                  </div>
                  <p className="text-slate-400 text-xs mt-3">
                    ✓ Can store 50MB - 1GB+ of PDFs • ✓ Works offline • ✓ Faster than localStorage
                  </p>
                </div>
              </div>
            </div>

            {pdfLibrary.length === 0 ? (
              <div className="text-center py-20">
                <div className="bg-slate-800 rounded-2xl p-12 border-2 border-dashed border-slate-600">
                  <Library className="mx-auto mb-4 text-slate-600" size={64} />
                  <h3 className="text-2xl font-bold mb-3">Your library is empty</h3>
                  <p className="text-slate-400 mb-6 max-w-md mx-auto">
                    Add your first PDF to start building your personal library. 
                    PDFs are stored in IndexedDB with {formatFileSize(storageInfo.available)} available space!
                  </p>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={!dbReady}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-3 rounded-lg font-semibold transition-colors inline-flex items-center gap-2"
                  >
                    <Upload size={20} />
                    Add Your First PDF
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {pdfLibrary.map((pdf) => {
                  const progressData = pdfProgress[pdf.id];
                  
                  return (
                    <div
                      key={pdf.id}
                      className="bg-slate-800 rounded-xl p-5 hover:bg-slate-750 transition-colors border border-slate-700 hover:border-indigo-500 cursor-pointer group"
                      onClick={() => openPdfFromLibrary(pdf)}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <div className="bg-indigo-600 p-3 rounded-lg">
                          <BookOpen size={24} />
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm(`Delete "${pdf.name}"?`)) {
                              deleteFromLibrary(pdf.id);
                            }
                          }}
                          className="opacity-0 group-hover:opacity-100 transition-opacity text-red-400 hover:text-red-300 p-2"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                      
                      <h3 className="font-bold text-lg mb-2 line-clamp-2" title={pdf.name}>
                        {pdf.name}
                      </h3>
                      
                      <div className="space-y-2 text-sm text-slate-400">
                        <div className="flex items-center gap-2">
                          <Clock size={14} />
                          <span>Last read: {formatDate(pdf.lastRead)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <HardDrive size={14} />
                          <span>{formatFileSize(pdf.size)}</span>
                        </div>
                        {progressData && (
                          <div className="bg-indigo-600/20 text-indigo-300 px-3 py-1 rounded-full inline-block">
                            On page {progressData.page}
                          </div>
                        )}
                      </div>
                      
                      <div className="mt-4 pt-4 border-t border-slate-700">
                        <span className="text-indigo-400 text-sm font-semibold group-hover:underline">
                          Open & Continue Reading →
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* Reader View */
          <div>
            {/* Controls */}
            <div className="bg-slate-800 rounded-xl p-4 mb-6 shadow-lg">
              <div className="flex items-center justify-between flex-wrap gap-4">
                {/* Navigation */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => goToPage(currentPage - 1)}
                    disabled={currentPage === 1}
                    className="bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed p-2 rounded-lg transition-colors"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  
                  <div className="flex items-center gap-2 bg-slate-700 px-4 py-2 rounded-lg">
                    <input
                      type="number"
                      min="1"
                      max={totalPages}
                      value={currentPage}
                      onChange={(e) => goToPage(parseInt(e.target.value))}
                      className="bg-slate-600 text-white w-16 px-2 py-1 rounded text-center"
                    />
                    <span className="text-slate-400">/ {totalPages}</span>
                  </div>
                  
                  <button
                    onClick={() => goToPage(currentPage + 1)}
                    disabled={currentPage === totalPages}
                    className="bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed p-2 rounded-lg transition-colors"
                  >
                    <ChevronRight size={20} />
                  </button>
                </div>

                {/* Zoom Controls */}
                <div className="flex items-center gap-2">
                  <Type className="text-slate-400" size={18} />
                  <button
                    onClick={() => setZoom(Math.max(50, zoom - 10))}
                    className="bg-slate-700 hover:bg-slate-600 p-2 rounded-lg transition-colors"
                    title="Zoom Out (Smaller Text)"
                  >
                    <ZoomOut size={20} />
                  </button>
                  <span className="bg-slate-700 px-4 py-2 rounded-lg min-w-[80px] text-center">
                    {zoom}%
                  </span>
                  <button
                    onClick={() => setZoom(Math.min(200, zoom + 10))}
                    className="bg-slate-700 hover:bg-slate-600 p-2 rounded-lg transition-colors"
                    title="Zoom In (Larger Text)"
                  >
                    <ZoomIn size={20} />
                  </button>
                </div>

                {/* Other Controls */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setRotation((rotation + 90) % 360)}
                    className="bg-slate-700 hover:bg-slate-600 p-2 rounded-lg transition-colors"
                    title="Rotate"
                  >
                    <RotateCw size={20} />
                  </button>
                </div>
              </div>
            </div>

            {/* PDF Canvas */}
            <div className="bg-slate-800 rounded-xl p-6 shadow-lg overflow-auto">
              <div className="flex justify-center">
                {isLoading ? (
                  <div className="text-center py-20">
                    <div className="animate-spin rounded-full h-16 w-16 border-4 border-indigo-500 border-t-transparent mx-auto mb-4"></div>
                    <p className="text-slate-400">Loading PDF...</p>
                  </div>
                ) : (
                  <canvas
                    ref={canvasRef}
                    className="shadow-2xl"
                    style={{ maxWidth: '100%', height: 'auto' }}
                  />
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <style>{`
        @keyframes slide-in {
          from {
            transform: translateX(400px);
            opacity: 0;
          }
          to {
            transform: translateX(0);
            opacity: 1;
          }
        }
        .animate-slide-in {
          animation: slide-in 0.4s ease-out;
        }
        .line-clamp-2 {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
      `}</style>
    </div>
  );
}