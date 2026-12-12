import { useState, useRef } from 'react';
import { useCallback } from 'react';
import toast from 'react-hot-toast';

export function useChatMediaRecording({ sendMediaMessage }: any) {
  const [isRecording, setIsRecording] = useState(false);

  const [recordingDuration, setRecordingDuration] = useState(0);

  const mediaRecorderRef = useRef(null);

  const recordedChunksRef = useRef([]);

  const recordingTimerRef = useRef(null);

  const recordingStreamRef = useRef(null);

  const getRecorderMimeType = useCallback(() => {
    if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) {
      return '';
    }
    const options = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/mpeg',
    ];
    return options.find((type) => MediaRecorder.isTypeSupported(type)) || '';
  }, []);

  const startRecording = useCallback(async () => {
    if (isRecording) return;

    if (!window.isSecureContext) {
      toast.error('Voice recording requires HTTPS or localhost.');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error('Voice recording is not supported in this browser.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      toast.error('Voice recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingStreamRef.current = stream;
      const mimeType = getRecorderMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recordedChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const chunks = recordedChunksRef.current;
        const resolvedMimeType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: resolvedMimeType });
        recordedChunksRef.current = [];

        if (recordingStreamRef.current) {
          recordingStreamRef.current.getTracks().forEach((track) => track.stop());
          recordingStreamRef.current = null;
        }

        if (blob.size === 0) {
          return;
        }

        const file = new File(
          [blob],
          `voice-${Date.now()}.${resolvedMimeType.includes('mp4') ? 'm4a' : 'webm'}`,
          { type: blob.type || resolvedMimeType }
        );
        const previewUrl = URL.createObjectURL(blob);
        await sendMediaMessage({ file, type: 'voice', previewUrl });
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingDuration(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);
    } catch (error) {
      console.error('Unable to start recording:', error);
      toast.error('Unable to access your microphone.');
    }
  }, [getRecorderMimeType, isRecording, sendMediaMessage]);

  const stopRecording = useCallback(() => {
    if (!mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') {
      return;
    }

    mediaRecorderRef.current.stop();
    mediaRecorderRef.current = null;
    setIsRecording(false);
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  }, []);

  return {
    isRecording,
    mediaRecorderRef,
    recordingDuration,
    recordingStreamRef,
    recordingTimerRef,
    startRecording,
    stopRecording,
  };
}
