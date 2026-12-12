let recorder: MediaRecorder | null = null;
let mediaStream: MediaStream | null = null;
let recordedChunks: Blob[] = [];

export async function startRecording(): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw new Error('Audio recording is not supported by this browser.');
  }

  mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  try {
    recorder = new MediaRecorder(mediaStream);
    recordedChunks = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) recordedChunks.push(event.data);
    };
    recorder.start();
  } catch (error) {
    mediaStream.getTracks().forEach((track) => track.stop());
    mediaStream = null;
    throw error;
  }
}

export async function stopRecording(): Promise<string> {
  if (!recorder) {
    throw new Error('No active recording');
  }

  const activeRecorder = recorder;
  return new Promise<string>((resolve, reject) => {
    activeRecorder.onstop = () => {
      const audioBlob = new Blob(recordedChunks, {
        type: activeRecorder.mimeType || 'audio/webm',
      });
      mediaStream?.getTracks().forEach((track) => track.stop());
      mediaStream = null;
      recorder = null;
      recordedChunks = [];
      resolve(URL.createObjectURL(audioBlob));
    };
    activeRecorder.onerror = () => {
      mediaStream?.getTracks().forEach((track) => track.stop());
      mediaStream = null;
      recorder = null;
      recordedChunks = [];
      reject(new Error('The browser could not finish recording audio.'));
    };
    activeRecorder.stop();
  });
}

export function getDemoAudioUri(): string {
  return '';
}

export function isRecording(): boolean {
  return recorder?.state === 'recording';
}
