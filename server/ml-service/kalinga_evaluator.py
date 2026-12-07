"""Production evaluation and inference module for Kalinga Project."""
import os
import json
from pathlib import Path
import torch
from transformers import AutoTokenizer, AutoModelForSequenceClassification

class KalingaEvaluator:
    def __init__(self, model_dir):
        """
        Initializes the Kalinga DistilBERT model evaluator.

        Args:
            model_dir (str or Path): Directory containing config.json, model.safetensors, and thresholds.json
        """
        self.model_dir = Path(model_dir)

        # Select best available device
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

        # Load settings
        with open(self.model_dir / "thresholds.json", "r", encoding="utf-8") as f:
            settings = json.load(f)

        self.thresholds = settings["thresholds"]
        self.max_length = settings["max_length"]

        # Load components
        self.tokenizer = AutoTokenizer.from_pretrained(str(self.model_dir))
        self.model = AutoModelForSequenceClassification.from_pretrained(str(self.model_dir)).to(self.device)
        self.model.eval()

        self.labels = [self.model.config.id2label[i] for i in range(self.model.config.num_labels)]

    def classify(self, text):
        """
        Classifies a single text string against the Kalinga categories.

        Args:
            text (str): Input paragraph or document segment

        Returns:
            dict: Category mappings to probabilities, thresholds, and final binary predictions
        """
        if not text or not text.strip():
            return {
                label: {"probability": 0.0, "threshold": self.thresholds[label], "prediction": 0}
                for label in self.labels
            }

        inputs = self.tokenizer(
            text,
            return_tensors="pt",
            truncation=True,
            max_length=self.max_length
        ).to(self.device)

        with torch.inference_mode():
            outputs = self.model(**inputs)
            probabilities = torch.sigmoid(outputs.logits)[0].cpu().tolist()

        return {
            label: {
                "probability": round(prob, 4),
                "threshold": round(self.thresholds[label], 2),
                "prediction": int(prob >= self.thresholds[label])
            }
            for label, prob in zip(self.labels, probabilities)
        }
