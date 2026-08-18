import React, { useState, useEffect, useRef } from 'react';
import { 
  FileText, 
  Upload, 
  Volume2, 
  Play, 
  Square, 
  Download, 
  CheckCircle2, 
  AlertCircle, 
  Sparkles, 
  Sliders, 
  RefreshCw, 
  Globe, 
  HelpCircle,
  Clock,
  Layers,
  Copy,
  Check,
  AlignLeft
} from 'lucide-react';
import { parseSubtitles, timeToMs, msToTime, convertToTextWithPauses } from './lib/subtitleParser';
import { fetchAvailableVoices, synthesizeSpeech, DEFAULT_VOICES } from './lib/edgeTts';
import { processVoiceOverPipeline, getCleanErrorMessage } from './lib/ffmpegService';

const SAMPLE_SRT = `1
00:00:01,000 --> 00:00:04,500
Welcome to VoiceOver Studio! Convert any subtitle file into speech automatically.

2
00:00:06,000 --> 00:00:09,500
This application processes everything inside your browser with zero backend server.

3
00:00:11,500 --> 00:00:15,000
Enjoy natural sounding neural voices powered by Microsoft Edge and WebAssembly!`;

export default function App() {
  // State management
  const [file, setFile] = useState(null);
  const [subtitles, setSubtitles] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('timeline'); // 'timeline' | 'textWithPauses'
  
  // Voice states
  const [voices, setVoices] = useState(DEFAULT_VOICES);
  const [selectedVoice, setSelectedVoice] = useState('en-US-AvaNeural');
  const [selectedLang, setSelectedLang] = useState('all');
  const [voiceSearch, setVoiceSearch] = useState('');
  const [loadingVoices, setLoadingVoices] = useState(false);

  // Audio pitch/rate/volume controls
  const [rate, setRate] = useState(0); // -50 to +100
  const [pitch, setPitch] = useState(0); // -50 to +50
  const [volume, setVolume] = useState(100); // 0 to 100

  // Text with pauses feature state
  const [copiedText, setCopiedText] = useState(false);
  const [includeInitialPause, setIncludeInitialPause] = useState(true);

  // Processing & pipeline state
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState({ step: '', current: 0, total: 0, message: '', percent: 0 });
  const [errorMessage, setErrorMessage] = useState('');

  // Result state
  const [resultAudio, setResultAudio] = useState(null); // { blobUrl, totalDurationSec }

  // Single line TTS preview state
  const [previewingId, setPreviewingId] = useState(null);
  const [testingVoice, setTestingVoice] = useState(false);
  const audioPreviewRef = useRef(null);

  // Load available voices on mount
  useEffect(() => {
    async function loadVoices() {
      setLoadingVoices(true);
      const voiceList = await fetchAvailableVoices();
      setVoices(voiceList);
      setLoadingVoices(false);
    }
    loadVoices();
  }, []);

  // Handle File Upload
  const handleFileChange = (e) => {
    const uploadedFile = e.target.files?.[0];
    if (!uploadedFile) return;

    if (!uploadedFile.name.endsWith('.srt') && !uploadedFile.name.endsWith('.vtt')) {
      setErrorMessage("Please upload a valid .srt or .vtt subtitle file.");
      return;
    }

    setFile(uploadedFile);
    setErrorMessage('');
    setResultAudio(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result;
      const parsed = parseSubtitles(content);
      if (parsed.length === 0) {
        setErrorMessage("Could not parse any valid subtitle segments from file.");
      } else {
        setSubtitles(parsed);
      }
    };
    reader.readAsText(uploadedFile);
  };

  // Load Demo Subtitle
  const handleLoadDemo = () => {
    setFile({ name: 'sample_demo.srt', size: SAMPLE_SRT.length });
    const parsed = parseSubtitles(SAMPLE_SRT);
    setSubtitles(parsed);
    setErrorMessage('');
    setResultAudio(null);
  };

  // Filter voices by language & search
  const availableLanguages = Array.from(new Set(voices.map(v => v.Locale.split('-')[0]))).sort();
  
  const filteredVoices = voices.filter(v => {
    const langMatch = selectedLang === 'all' || v.Locale.startsWith(selectedLang);
    const searchMatch = !voiceSearch || 
      v.FriendlyName.toLowerCase().includes(voiceSearch.toLowerCase()) || 
      v.ShortName.toLowerCase().includes(voiceSearch.toLowerCase()) ||
      v.Locale.toLowerCase().includes(voiceSearch.toLowerCase());
    return langMatch && searchMatch;
  });

  // Test single segment TTS audio preview
  const handleTestSegmentAudio = async (segment) => {
    if (previewingId === segment.id) {
      if (audioPreviewRef.current) {
        audioPreviewRef.current.pause();
      }
      setPreviewingId(null);
      return;
    }

    try {
      setPreviewingId(segment.id);
      const rateStr = rate >= 0 ? `+${rate}%` : `${rate}%`;
      const pitchStr = pitch >= 0 ? `+${pitch}Hz` : `${pitch}Hz`;
      const volStr = `${volume}%`;

      const audioBytes = await synthesizeSpeech(segment.text, selectedVoice, { rate: rateStr, pitch: pitchStr, volume: volStr });
      const blob = new Blob([audioBytes.buffer], { type: 'audio/mp3' });
      const url = URL.createObjectURL(blob);

      if (audioPreviewRef.current) {
        audioPreviewRef.current.src = url;
        audioPreviewRef.current.play();
        audioPreviewRef.current.onended = () => setPreviewingId(null);
      }
    } catch (err) {
      const cleanMsg = getCleanErrorMessage(err);
      setErrorMessage("Segment preview failed: " + cleanMsg);
      setPreviewingId(null);
    }
  };

  // Test voice sample preview
  const handleTestVoiceSample = async () => {
    if (testingVoice) return;
    setTestingVoice(true);
    try {
      const sampleText = "Hello! This is a test sample of the selected Microsoft Edge neural voice.";
      const rateStr = rate >= 0 ? `+${rate}%` : `${rate}%`;
      const pitchStr = pitch >= 0 ? `+${pitch}Hz` : `${pitch}Hz`;
      const volStr = `${volume}%`;

      const audioBytes = await synthesizeSpeech(sampleText, selectedVoice, { rate: rateStr, pitch: pitchStr, volume: volStr });
      const blob = new Blob([audioBytes.buffer], { type: 'audio/mp3' });
      const url = URL.createObjectURL(blob);

      if (audioPreviewRef.current) {
        audioPreviewRef.current.src = url;
        audioPreviewRef.current.play();
        audioPreviewRef.current.onended = () => setTestingVoice(false);
      }
    } catch (err) {
      const cleanMsg = getCleanErrorMessage(err);
      setErrorMessage("Voice sample preview failed: " + cleanMsg);
      setTestingVoice(false);
    }
  };

  // Handle Subtitle Text Change
  const handleTextChange = (id, newText) => {
    setSubtitles(prev => prev.map(item => item.id === id ? { ...item, text: newText } : item));
  };

  // Run Voice-Over Pipeline
  const handleStartGeneration = async () => {
    if (subtitles.length === 0) {
      setErrorMessage("Please upload an SRT subtitle file first.");
      return;
    }

    setIsProcessing(true);
    setErrorMessage('');
    setResultAudio(null);
    setProgress({ step: 'init', current: 0, total: subtitles.length, message: 'Initializing FFmpeg WASM engine...', percent: 5 });

    try {
      const rateStr = rate >= 0 ? `+${rate}%` : `${rate}%`;
      const pitchStr = pitch >= 0 ? `+${pitch}Hz` : `${pitch}Hz`;
      const volStr = `${volume}%`;

      const result = await processVoiceOverPipeline(
        subtitles,
        selectedVoice,
        { rate: rateStr, pitch: pitchStr, volume: volStr },
        (prog) => {
          let p = 10;
          if (prog.total > 0) {
            p = Math.round(10 + (prog.current / prog.total) * 80);
          }
          if (prog.step === 'completed') p = 100;
          setProgress({
            step: prog.step,
            current: prog.current,
            total: prog.total,
            message: prog.message,
            percent: p
          });
        }
      );

      setResultAudio(result);
    } catch (err) {
      const cleanMsg = getCleanErrorMessage(err);
      console.error("Pipeline generation error detail:", err);
      setErrorMessage("Voice-over generation error: " + cleanMsg);
    } finally {
      setIsProcessing(false);
    }
  };

  // Generated Text with Pauses e.g. [pause: X.XXsec]
  const formattedTextWithPauses = convertToTextWithPauses(subtitles, { includeInitialPause });

  const handleCopyTextWithPauses = () => {
    navigator.clipboard.writeText(formattedTextWithPauses);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  const handleDownloadTextWithPauses = () => {
    const element = document.createElement("a");
    const fileBlob = new Blob([formattedTextWithPauses], { type: 'text/plain;charset=utf-8' });
    element.href = URL.createObjectURL(fileBlob);
    element.download = `${file?.name?.replace(/\.[^/.]+$/, "") || "subtitles"}_with_pauses.txt`;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  // Filter displayed subtitles by search
  const filteredSubtitles = subtitles.filter(s => 
    s.text.toLowerCase().includes(searchQuery.toLowerCase()) || 
    s.startString.includes(searchQuery)
  );

  const totalSubtitleDurationMs = subtitles.length > 0 ? subtitles[subtitles.length - 1].endTime : 0;

  return (
    <div style={{ minHeight: '100vh', padding: '32px 20px', maxWidth: '1280px', margin: '0 auto' }}>
      <audio ref={audioPreviewRef} style={{ display: 'none' }} />

      {/* Header Bar */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '6px' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'var(--primary-gradient)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'var(--shadow-glow)' }}>
              <Volume2 size={24} color="#fff" />
            </div>
            <h1 style={{ fontSize: '1.8rem', fontWeight: '800', background: 'linear-gradient(to right, #fff, var(--primary-light))', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              VoiceOver SRT Studio
            </h1>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.92rem' }}>
            100% Client-Side Subtitle to Audio Voice-Over Converter & Text-with-Pauses Generator
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="badge badge-purple">
            <Sparkles size={14} /> Zero Backend
          </span>
          <span className="badge badge-cyan">
            <Globe size={14} /> Edge Neural Voices
          </span>
          <span className="badge badge-emerald">
            <CheckCircle2 size={14} /> SharedArrayBuffer Isolated
          </span>
        </div>
      </header>

      {/* Edge Browser Disclaimer Banner */}
      <div style={{ background: 'hsla(38, 92%, 50%, 0.1)', border: '1px solid hsla(38, 92%, 50%, 0.3)', borderRadius: 'var(--radius-sm)', padding: '12px 16px', marginBottom: '24px', display: 'flex', alignItems: 'center', gap: '12px', color: 'hsl(38, 92%, 80%)', fontSize: '0.88rem' }}>
        <HelpCircle size={20} color="var(--accent-amber)" style={{ flexShrink: 0 }} />
        <div>
          <strong>Browser Compatibility Note:</strong> Microsoft Edge Neural Voices connect via client WebSocket. If accessing outside Microsoft Edge, automatic Web Speech API fallback is activated seamlessly.
        </div>
      </div>

      {/* Global Error Banner */}
      {errorMessage && (
        <div style={{ background: 'hsla(0, 85%, 60%, 0.15)', border: '1px solid hsla(0, 85%, 60%, 0.4)', borderRadius: 'var(--radius-sm)', padding: '14px 18px', marginBottom: '24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#ff8888' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <AlertCircle size={20} />
            <span>{errorMessage}</span>
          </div>
          <button onClick={() => setErrorMessage('')} style={{ background: 'none', border: 'none', color: '#ff8888', cursor: 'pointer', fontWeight: 'bold' }}>✕</button>
        </div>
      )}

      {/* Main App Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '24px', marginBottom: '28px' }}>
        
        {/* Column 1: Upload & Subtitle Controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          {/* File Upload Panel */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: '700', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Upload size={18} color="var(--primary-light)" /> 1. Upload Subtitle File (.srt / .vtt)
            </h2>

            <label style={{ display: 'block', border: '2px dashed var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '30px 20px', textAlign: 'center', cursor: 'pointer', transition: 'all 0.25s ease', background: 'hsla(224, 20%, 12%, 0.5)' }}>
              <input type="file" accept=".srt,.vtt" onChange={handleFileChange} style={{ display: 'none' }} />
              <FileText size={40} color="var(--primary)" style={{ margin: '0 auto 12px', display: 'block', opacity: 0.8 }} />
              <div style={{ fontWeight: '600', fontSize: '0.95rem', marginBottom: '4px' }}>
                {file ? file.name : "Click or Drag & Drop SRT / VTT file here"}
              </div>
              <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                {file ? `${(file.size / 1024).toFixed(1)} KB` : "Supports standard .srt and .vtt subtitle formats"}
              </div>
            </label>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Want to test right away?</span>
              <button onClick={handleLoadDemo} className="btn-secondary" style={{ fontSize: '0.82rem', padding: '6px 12px' }}>
                <Sparkles size={14} color="var(--accent-cyan)" /> Load Demo SRT
              </button>
            </div>

            {subtitles.length > 0 && (
              <div style={{ marginTop: '18px', paddingTop: '14px', borderTop: '1px solid var(--border-subtle)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div style={{ background: 'hsla(224, 20%, 14%, 0.6)', padding: '10px 14px', borderRadius: 'var(--radius-sm)' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>TOTAL SEGMENTS</div>
                  <div style={{ fontSize: '1.2rem', fontWeight: '700', color: 'var(--primary-light)' }}>{subtitles.length}</div>
                </div>
                <div style={{ background: 'hsla(224, 20%, 14%, 0.6)', padding: '10px 14px', borderRadius: 'var(--radius-sm)' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>TIMELINE DURATION</div>
                  <div style={{ fontSize: '1.2rem', fontWeight: '700', color: 'var(--accent-cyan)' }}>{msToTime(totalSubtitleDurationMs).split(',')[0]}</div>
                </div>
              </div>
            )}
          </div>

          {/* Voice Selection & Audio Configurator */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: '700', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Sliders size={18} color="var(--primary-light)" /> 2. Select Neural Voice & Tuning
            </h2>

            {/* Language & Voice Filters */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '6px' }}>LANGUAGE FILTER</label>
                <select 
                  value={selectedLang} 
                  onChange={(e) => setSelectedLang(e.target.value)} 
                  className="glass-input"
                  style={{ width: '100%' }}
                >
                  <option value="all">All Languages ({voices.length})</option>
                  {availableLanguages.map(lang => (
                    <option key={lang} value={lang}>{lang.toUpperCase()}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '6px' }}>SEARCH VOICE</label>
                <input 
                  type="text" 
                  placeholder="e.g. Ava, Guy, French..." 
                  value={voiceSearch} 
                  onChange={(e) => setVoiceSearch(e.target.value)} 
                  className="glass-input" 
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            {/* Voice Dropdown Menu */}
            <div style={{ marginBottom: '18px' }}>
              <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '6px' }}>
                SELECT EDGE NEURAL VOICE {loadingVoices && "(Loading live catalog...)"}
              </label>
              <select 
                value={selectedVoice} 
                onChange={(e) => setSelectedVoice(e.target.value)}
                className="glass-input"
                style={{ width: '100%', fontSize: '0.9rem', padding: '12px' }}
              >
                {filteredVoices.map(v => (
                  <option key={v.ShortName} value={v.ShortName}>
                    {v.FriendlyName} ({v.Gender})
                  </option>
                ))}
              </select>
            </div>

            <button 
              onClick={handleTestVoiceSample} 
              disabled={testingVoice} 
              className="btn-secondary" 
              style={{ width: '100%', marginBottom: '20px', justifyContent: 'center' }}
            >
              {testingVoice ? <RefreshCw size={16} className="pulse-active" /> : <Play size={16} />} 
              {testingVoice ? "Testing Voice Sample..." : "Test Selected Voice Sample"}
            </button>

            {/* Sliders for Speed, Pitch, Volume */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '6px' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Speech Rate (Speed)</span>
                  <span style={{ fontWeight: '600', color: 'var(--primary-light)' }}>{rate >= 0 ? `+${rate}%` : `${rate}%`}</span>
                </div>
                <input 
                  type="range" min="-50" max="100" step="5" 
                  value={rate} onChange={(e) => setRate(Number(e.target.value))} 
                  style={{ width: '100%', accentColor: 'var(--primary)' }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '6px' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Pitch Inflection</span>
                  <span style={{ fontWeight: '600', color: 'var(--accent-cyan)' }}>{pitch >= 0 ? `+${pitch}Hz` : `${pitch}Hz`}</span>
                </div>
                <input 
                  type="range" min="-50" max="50" step="5" 
                  value={pitch} onChange={(e) => setPitch(Number(e.target.value))} 
                  style={{ width: '100%', accentColor: 'var(--accent-cyan)' }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '6px' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Volume Output</span>
                  <span style={{ fontWeight: '600', color: 'var(--accent-emerald)' }}>{volume}%</span>
                </div>
                <input 
                  type="range" min="0" max="100" step="5" 
                  value={volume} onChange={(e) => setVolume(Number(e.target.value))} 
                  style={{ width: '100%', accentColor: 'var(--accent-emerald)' }}
                />
              </div>
            </div>

          </div>

        </div>

        {/* Column 2: Tabbed View (Subtitle Timeline OR Text with [pause: X.XXsec]) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', height: '100%', minHeight: '420px' }}>
            
            {/* Tab Switching Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', pb: '12px', flexWrap: 'wrap', gap: '12px' }}>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button 
                  onClick={() => setActiveTab('timeline')} 
                  className={activeTab === 'timeline' ? 'btn-primary' : 'btn-secondary'}
                  style={{ padding: '8px 16px', fontSize: '0.88rem' }}
                >
                  <Layers size={16} /> Subtitle Timeline ({subtitles.length})
                </button>
                <button 
                  onClick={() => setActiveTab('textWithPauses')} 
                  className={activeTab === 'textWithPauses' ? 'btn-primary' : 'btn-secondary'}
                  style={{ padding: '8px 16px', fontSize: '0.88rem', background: activeTab === 'textWithPauses' ? 'linear-gradient(135deg, hsl(186, 100%, 45%) 0%, hsl(250, 84%, 60%) 100%)' : '' }}
                >
                  <AlignLeft size={16} /> Text with Pauses [pause: X.XXsec]
                </button>
              </div>

              {activeTab === 'timeline' && (
                <input 
                  type="text" 
                  placeholder="Search segment text..." 
                  value={searchQuery} 
                  onChange={(e) => setSearchQuery(e.target.value)} 
                  className="glass-input" 
                  style={{ fontSize: '0.82rem', padding: '6px 12px', minWidth: '160px' }}
                />
              )}
            </div>

            {/* TAB 1: Subtitle Timeline Table */}
            {activeTab === 'timeline' && (
              <div style={{ flex: 1, overflowY: 'auto', maxHeight: '380px', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                {filteredSubtitles.length === 0 ? (
                  <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    {subtitles.length === 0 ? "Upload an SRT file or click 'Load Demo SRT' to populate timeline segments." : "No segments match your search query."}
                  </div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                    <thead>
                      <tr style={{ background: 'hsla(224, 20%, 14%, 0.8)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)', textAlign: 'left' }}>
                        <th style={{ padding: '10px', width: '50px' }}>#</th>
                        <th style={{ padding: '10px', width: '110px' }}>START</th>
                        <th style={{ padding: '10px', width: '110px' }}>END</th>
                        <th style={{ padding: '10px' }}>SUBTITLE TEXT</th>
                        <th style={{ padding: '10px', width: '50px', textAlign: 'center' }}>TEST</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSubtitles.map((sub, idx) => (
                        <tr key={sub.id} style={{ borderBottom: '1px solid hsla(224, 20%, 16%, 0.5)', background: idx % 2 === 0 ? 'transparent' : 'hsla(224, 20%, 12%, 0.3)' }}>
                          <td style={{ padding: '10px', color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>{sub.id}</td>
                          <td style={{ padding: '10px', color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>{sub.startString}</td>
                          <td style={{ padding: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>{sub.endString}</td>
                          <td style={{ padding: '10px' }}>
                            <input 
                              type="text" 
                              value={sub.text} 
                              onChange={(e) => handleTextChange(sub.id, e.target.value)} 
                              className="glass-input"
                              style={{ width: '100%', padding: '4px 8px', fontSize: '0.85rem' }}
                            />
                          </td>
                          <td style={{ padding: '10px', textAlign: 'center' }}>
                            <button 
                              onClick={() => handleTestSegmentAudio(sub)} 
                              style={{ background: previewingId === sub.id ? 'var(--primary)' : 'hsla(224, 20%, 18%, 0.8)', border: 'none', borderRadius: '4px', padding: '6px', color: '#fff', cursor: 'pointer' }}
                              title="Preview TTS audio for this segment"
                            >
                              {previewingId === sub.id ? <Square size={14} /> : <Play size={14} />}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* TAB 2: Formatted Text with Pauses [pause: X.XXsec] */}
            {activeTab === 'textWithPauses' && (
              <div style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    <input 
                      type="checkbox" 
                      checked={includeInitialPause} 
                      onChange={(e) => setIncludeInitialPause(e.target.checked)} 
                      style={{ accentColor: 'var(--primary)' }}
                    />
                    Include initial start delay pause tag
                  </label>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button 
                      onClick={handleCopyTextWithPauses} 
                      disabled={!formattedTextWithPauses}
                      className="btn-secondary" 
                      style={{ padding: '6px 12px', fontSize: '0.82rem' }}
                    >
                      {copiedText ? <Check size={14} color="var(--accent-emerald)" /> : <Copy size={14} />}
                      {copiedText ? "Copied!" : "Copy Text"}
                    </button>
                    
                    <button 
                      onClick={handleDownloadTextWithPauses} 
                      disabled={!formattedTextWithPauses}
                      className="btn-secondary" 
                      style={{ padding: '6px 12px', fontSize: '0.82rem' }}
                    >
                      <Download size={14} /> Download .txt
                    </button>
                  </div>
                </div>

                <textarea 
                  readOnly 
                  value={formattedTextWithPauses || "Upload an SRT file to generate text with [pause: X.XXsec] markers automatically."}
                  className="glass-input"
                  style={{ 
                    flex: 1, 
                    minHeight: '260px', 
                    width: '100%', 
                    fontFamily: 'var(--font-mono)', 
                    fontSize: '0.9rem', 
                    lineHeight: '1.6', 
                    resize: 'none',
                    background: 'hsla(224, 25%, 8%, 0.9)',
                    padding: '16px',
                    color: formattedTextWithPauses ? 'var(--text-main)' : 'var(--text-dim)'
                  }}
                />
              </div>
            )}

            {/* Pipeline Action Panel */}
            <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)' }}>
              
              <button 
                onClick={handleStartGeneration} 
                disabled={isProcessing || subtitles.length === 0} 
                className="btn-primary pulse-active"
                style={{ width: '100%', padding: '16px', fontSize: '1.05rem', marginBottom: '16px' }}
              >
                {isProcessing ? (
                  <>
                    <RefreshCw size={20} className="pulse-active" /> Generating Voice-Over Audio ({progress.percent}%)...
                  </>
                ) : (
                  <>
                    <Sparkles size={20} /> Generate Voice-Over Audio Track (.mp3)
                  </>
                )}
              </button>

              {/* Progress Indicator */}
              {isProcessing && (
                <div style={{ background: 'hsla(224, 20%, 12%, 0.8)', borderRadius: 'var(--radius-sm)', padding: '14px', border: '1px solid var(--border-active)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '8px' }}>
                    <span style={{ color: 'var(--primary-light)', fontWeight: '600' }}>{progress.message}</span>
                    <span style={{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>{progress.percent}%</span>
                  </div>
                  
                  {/* Progress Bar Container */}
                  <div style={{ width: '100%', height: '8px', background: 'hsla(224, 20%, 20%, 0.8)', borderRadius: 'var(--radius-full)', overflow: 'hidden' }}>
                    <div 
                      style={{ 
                        height: '100%', 
                        width: `${progress.percent}%`, 
                        background: 'var(--primary-gradient)', 
                        transition: 'width 0.3s ease',
                        boxShadow: 'var(--shadow-glow)'
                      }} 
                    />
                  </div>
                </div>
              )}

              {/* Result & Export Panel */}
              {resultAudio && (
                <div style={{ background: 'hsla(155, 75%, 48%, 0.1)', border: '1px solid hsla(155, 75%, 48%, 0.4)', borderRadius: 'var(--radius-md)', padding: '20px', marginTop: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--accent-emerald)', fontWeight: '700', fontSize: '1rem', marginBottom: '12px' }}>
                    <CheckCircle2 size={22} /> Voice-Over Audio Ready! ({resultAudio.totalDurationSec}s)
                  </div>

                  <audio 
                    controls 
                    src={resultAudio.blobUrl} 
                    style={{ width: '100%', marginBottom: '14px', borderRadius: 'var(--radius-sm)' }}
                  />

                  <div style={{ display: 'flex', gap: '12px' }}>
                    <a 
                      href={resultAudio.blobUrl} 
                      download={`voiceover_${file?.name?.replace(/\.[^/.]+$/, "") || "output"}.mp3`}
                      className="btn-primary" 
                      style={{ flex: 1, textDecoration: 'none', background: 'linear-gradient(135deg, hsl(155, 75%, 45%) 0%, hsl(186, 100%, 45%) 100%)' }}
                    >
                      <Download size={18} /> Download Voice-Over (.mp3)
                    </a>
                  </div>
                </div>
              )}

            </div>

          </div>

        </div>

      </div>

      {/* Footer */}
      <footer style={{ marginTop: '40px', paddingTop: '20px', borderTop: '1px solid var(--border-subtle)', textAlign: 'center', color: 'var(--text-dim)', fontSize: '0.82rem' }}>
        VoiceOver SRT Studio • Built for Client-Side Edge TTS & FFmpeg.wasm • Deployed on Firebase Hosting
      </footer>
    </div>
  );
}
