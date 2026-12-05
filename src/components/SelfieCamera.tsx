import React, { useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, CheckCircle, AlertTriangle } from "lucide-react";

interface SelfieCameraProps {
  onCapture: (base64Image: string) => void;
  capturedImage: string | null;
  onRetake: () => void;
}

export const SelfieCamera: React.FC<SelfieCameraProps> = ({
  onCapture,
  capturedImage,
  onRetake,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  const startCamera = async () => {
    setCameraError(null);
    setIsReady(false);
    try {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user", // Wajib kamera depan
          width: { ideal: 720 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current?.play();
          setIsReady(true);
        };
      }
    } catch (err: any) {
      setCameraError(
        "Akses kamera depan ditolak atau tidak tersedia. Aktifkan izin kamera pada browser Chrome/Safari Anda lalu muat ulang."
      );
    }
  };

  useEffect(() => {
    if (!capturedImage) {
      startCamera();
    }
    return () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [capturedImage]);

  const handleTakePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Mirror horizontal agar sesuai tampilan selfie alami
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }
    onCapture(dataUrl);
  };

  if (cameraError) {
    return (
      <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 space-y-3">
        <div className="flex items-start gap-2">
          <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <p className="text-sm font-medium">{cameraError}</p>
        </div>
        <button
          type="button"
          onClick={startCamera}
          className="w-full py-2.5 px-4 bg-red-600 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2"
        >
          <RefreshCw className="w-4 h-4" /> Coba Aktifkan Kamera Lagi
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative w-full aspect-[3/4] max-h-80 bg-slate-900 rounded-2xl overflow-hidden border-2 border-slate-200 mx-auto">
        {!capturedImage ? (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover scale-x-[-1]"
            />
            <div className="absolute inset-x-0 bottom-3 flex justify-center">
              <span className="bg-black/60 text-white text-xs px-3 py-1 rounded-full">
                Posisikan wajah & latar ruang KSE terlihat jelas
              </span>
            </div>
          </>
        ) : (
          <img
            src={capturedImage}
            alt="Preview Selfie Absensi"
            className="w-full h-full object-cover"
          />
        )}
      </div>

      <canvas ref={canvasRef} className="hidden" />

      {!capturedImage ? (
        <button
          type="button"
          disabled={!isReady}
          onClick={handleTakePhoto}
          className="w-full py-3.5 px-4 bg-sky-600 hover:bg-sky-700 disabled:bg-slate-400 text-white font-semibold rounded-xl shadow flex items-center justify-center gap-2 transition"
        >
          <Camera className="w-5 h-5" />
          {isReady ? "Ambil Foto Selfie Sekarang" : "Menyiapkan Kamera Depan..."}
        </button>
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRetake}
            className="flex-1 py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-xl flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-4 h-4" /> Foto Ulang
          </button>
          <div className="flex-1 py-3 px-4 bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold rounded-xl flex items-center justify-center gap-2 text-sm">
            <CheckCircle className="w-4 h-4" /> Selfie Siap
          </div>
        </div>
      )}
    </div>
  );
};