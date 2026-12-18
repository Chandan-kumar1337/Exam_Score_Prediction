import joblib
from fastapi import FastAPI
from pydantic import BaseModel,Field
import pandas as pd
from typing import Literal
from fastapi.middleware.cors import CORSMiddleware


model=joblib.load("Exam_score_model.pkl")

app= FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class StudentData(BaseModel):
  Study_Hours_Per_Day: float = Field(...,ge=0,le=14)
  Attendance_Percentage: float=Field(...,ge=0,le=100)
  AI_Tools_Usage_Hours: float=Field(...,ge=0,le=8)
  AI_Usage_Purpose: str= Literal['Summarization','Concept Understanding',
                                'Direct Assignment Solving', 'Not Used']
  Sleep_Hours_Per_Night: float=Field(...,ge=0,le=12)
  Previous_GPA: float=Field(...,ge=0,le=10)
  
#Describe what we send back
class PredictionResponse(BaseModel):
   predicted_Final_exam_score:float


@app.get("/")
def greet():
    return {"To kaise hai aaplog"}

@app.post("/predict", response_model=PredictionResponse)
def predict(data:StudentData):
    input_row=pd.DataFrame([{
    'Study_Hours_Per_Day':data.Study_Hours_Per_Day,
    'Attendance_Percentage':data.Attendance_Percentage,
    'AI_Tools_Usage_Hours':data.AI_Tools_Usage_Hours,
    'AI_Usage_Purpose':data.AI_Usage_Purpose,
    'Sleep_Hours_Per_Night':data.Sleep_Hours_Per_Night,
    'Previous_GPA':data.Previous_GPA
         }])

    prediction = float(model.predict(input_row)[0])
    prediction = max(0.0, min(100.0, prediction))   # keep score within 0-100
    return PredictionResponse(predicted_Final_exam_score=round(prediction, 2))

