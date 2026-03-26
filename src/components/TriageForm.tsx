import React, { useState, useRef } from 'react';
import { User } from 'firebase/auth';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { GoogleGenAI, Type } from '@google/genai';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

interface TriageFormProps {
  user: User;
  role: string | null;
}

export default function TriageForm({ user, role }: TriageFormProps) {
  const [age, setAge] = useState('');
  const [temp, setTemp] = useState('');
  const [breathing, setBreathing] = useState('');
  const [duration, setDuration] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [image, setImage] = useState<string | null>(null);
  
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      let visionMalnutritionFlag = false;

      if (image) {
        const base64Data = image.split(',')[1];
        const mimeType = image.split(';')[0].split(':')[1];
        
        // 1. Simulate Vision API Call
        const visionResponse = await ai.models.generateContent({
          model: 'gemini-3.1-pro-preview',
          contents: {
            parts: [
              { text: "Analyze this image of a patient. Does the patient show physical signs of severe acute malnutrition, wasting, or edema? Reply with a strict JSON object: {\"malnutrition_detected\": boolean}" },
              { inlineData: { data: base64Data, mimeType } }
            ]
          },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                malnutrition_detected: { type: Type.BOOLEAN }
              },
              required: ["malnutrition_detected"]
            }
          }
        });
        
        if (visionResponse.text) {
          const visionResult = JSON.parse(visionResponse.text);
          visionMalnutritionFlag = visionResult.malnutrition_detected;
        }
      }

      // 2. Prepare parts for Gemini Diagnostic Engine
      const parts: any[] = [
        {
          text: `You are an expert clinical triage assistant designed to support Community Health Volunteers (CHVs) in rural East Africa. Your primary goal is to identify early warning signs of acute malaria, pneumonia, and severe acute malnutrition (SAM) to prevent child mortality within a 24-hour window.
          
Patient Data:
- Age: ${age} months
- Temperature: ${temp} °C
- Breathing Rate: ${breathing} breaths/min
- Duration of illness: ${duration} days
- Reported Symptoms: ${symptoms}
- Vision API Malnutrition Flag: ${visionMalnutritionFlag}

Analyze the inputs and output a strict JSON object with the requested schema.`
        }
      ];

      // 3. Call Gemini Diagnostic Engine
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-pro-preview',
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              triage_level: { type: Type.STRING, enum: ["CRITICAL", "MODERATE", "MONITOR"] },
              primary_suspect: { type: Type.STRING, enum: ["Malaria", "Pneumonia", "Malnutrition", "Unknown/Other"] },
              confidence_score: { type: Type.NUMBER },
              chv_action_required: { type: Type.STRING },
              outbreak_alert_flag: { type: Type.BOOLEAN }
            },
            required: ["triage_level", "primary_suspect", "confidence_score", "chv_action_required", "outbreak_alert_flag"]
          }
        }
      });

      if (!response.text) throw new Error("No response from AI");
      
      const aiResult = JSON.parse(response.text);
      setResult({ ...aiResult, visionMalnutritionFlag });

      // 4. Save to Firestore
      const record = {
        patientAgeMonths: Number(age),
        temperature: Number(temp),
        breathingRate: Number(breathing),
        durationDays: Number(duration),
        symptoms: symptoms.split(',').map(s => s.trim()).filter(Boolean),
        visionMalnutritionFlag: visionMalnutritionFlag,
        triageLevel: aiResult.triage_level,
        primarySuspect: aiResult.primary_suspect,
        confidenceScore: aiResult.confidence_score,
        chvActionRequired: aiResult.chv_action_required,
        outbreakAlertFlag: aiResult.outbreak_alert_flag,
        chvId: user.uid,
        district: 'Nairobi', // Hardcoded for demo, normally from user profile
        timestamp: serverTimestamp()
      };

      await addDoc(collection(db, 'triage_records'), record);

    } catch (err: any) {
      console.error(err);
      setError(err.message || "An error occurred during triage.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <div className="bg-white p-6 sm:p-8 rounded-2xl shadow-sm border border-gray-100">
        <h2 className="text-2xl font-semibold mb-6">New Patient Triage</h2>
        
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Age (Months)</label>
              <input 
                type="number" 
                required 
                min="0"
                value={age}
                onChange={e => setAge(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                placeholder="e.g. 24"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Temperature (°C)</label>
              <input 
                type="number" 
                step="0.1"
                required 
                value={temp}
                onChange={e => setTemp(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                placeholder="e.g. 38.5"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Breathing Rate (bpm)</label>
              <input 
                type="number" 
                required 
                value={breathing}
                onChange={e => setBreathing(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                placeholder="e.g. 40"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Duration (Days)</label>
              <input 
                type="number" 
                required 
                min="0"
                value={duration}
                onChange={e => setDuration(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                placeholder="e.g. 3"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Symptoms (comma separated)</label>
            <textarea 
              required 
              rows={3}
              value={symptoms}
              onChange={e => setSymptoms(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
              placeholder="e.g. cough, lethargy, vomiting"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Patient Photo (Optional, for Malnutrition Vision API)</label>
            <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-gray-300 border-dashed rounded-lg hover:border-blue-400 transition-colors">
              <div className="space-y-1 text-center">
                {image ? (
                  <div className="flex flex-col items-center">
                    <img src={image} alt="Patient" className="h-32 object-cover rounded mb-2" />
                    <button type="button" onClick={() => setImage(null)} className="text-sm text-red-600 font-medium">Remove</button>
                  </div>
                ) : (
                  <>
                    <div className="flex text-sm text-gray-600 justify-center">
                      <label className="relative cursor-pointer bg-white rounded-md font-medium text-blue-600 hover:text-blue-500 focus-within:outline-none">
                        <span>Upload a file</span>
                        <input ref={fileInputRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={handleImageUpload} />
                      </label>
                      <p className="pl-1">or take a photo</p>
                    </div>
                    <p className="text-xs text-gray-500">PNG, JPG up to 5MB</p>
                  </>
                )}
              </div>
            </div>
          </div>

          <button 
            type="submit" 
            disabled={loading}
            className="w-full bg-blue-600 text-white py-3 rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-70 disabled:cursor-not-allowed"
          >
            {loading ? 'Analyzing with AI...' : 'Run Triage Analysis'}
          </button>
        </form>

        {error && (
          <div className="mt-6 p-4 bg-red-50 text-red-700 rounded-lg border border-red-100 text-sm">
            {error}
          </div>
        )}

        {result && (
          <div className="mt-8 border-t border-gray-100 pt-8">
            <h3 className="text-lg font-semibold mb-4">Triage Results</h3>
            
            <div className={`p-4 rounded-lg mb-4 border ${
              result.triage_level === 'CRITICAL' ? 'bg-red-50 border-red-200 text-red-900' : 
              result.triage_level === 'MODERATE' ? 'bg-yellow-50 border-yellow-200 text-yellow-900' : 
              'bg-green-50 border-green-200 text-green-900'
            }`}>
              <div className="flex justify-between items-center mb-2">
                <span className="font-bold text-lg">{result.triage_level} PRIORITY</span>
                <span className="text-sm font-medium opacity-80">{result.confidence_score}% Confidence</span>
              </div>
              <p className="text-sm mb-1"><span className="font-semibold">Suspected:</span> {result.primary_suspect}</p>
              {result.vision_malnutrition_flag && (
                <p className="text-sm font-semibold text-orange-700 mt-2">⚠️ Vision API detected physical signs of malnutrition.</p>
              )}
            </div>

            <div className="bg-gray-50 p-4 rounded-lg border border-gray-200">
              <h4 className="text-sm font-semibold text-gray-700 mb-1">Required Action:</h4>
              <p className="text-gray-900">{result.chv_action_required}</p>
            </div>

            {result.outbreak_alert_flag && (
              <div className="mt-4 p-3 bg-orange-50 border border-orange-200 text-orange-800 rounded-lg text-sm font-medium">
                🚨 Outbreak Alert Flagged: This case has been escalated to the Ministry of Health dashboard.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
