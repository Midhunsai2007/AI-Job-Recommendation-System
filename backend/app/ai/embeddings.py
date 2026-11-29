import logging
import os
from pathlib import Path
from threading import Lock
from typing import Dict, List, Tuple

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

import faiss
import numpy as np
from sklearn.feature_extraction.text import HashingVectorizer

from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

_model_lock = Lock()
_st_model = None
_embedding_backend_name = ""


def _load_sentence_transformer():
    global _st_model, _embedding_backend_name
    with _model_lock:
        if _st_model is not None:
            return _st_model
        if settings.DISABLE_SENTENCE_TRANSFORMER:
            _st_model = False
            _embedding_backend_name = "sklearn-hashing-fallback:384d"
            logger.info("Using lightweight embedding backend: %s", _embedding_backend_name)
            return _st_model
        try:
            from sentence_transformers import SentenceTransformer

            _st_model = SentenceTransformer(settings.EMBEDDING_MODEL)
            _embedding_backend_name = f"sentence-transformers:{settings.EMBEDDING_MODEL}"
            logger.info("Loaded embedding model: %s", _embedding_backend_name)
        except Exception as exc:
            logger.warning(
                "Could not load SentenceTransformer (%s): %s. Falling back to HashingVectorizer.",
                settings.EMBEDDING_MODEL,
                exc,
            )
            _st_model = False
            _embedding_backend_name = "sklearn-hashing-fallback:384d"
        return _st_model


def get_embedding_backend_name() -> str:
    if not _embedding_backend_name:
        _load_sentence_transformer()
    return _embedding_backend_name


def _normalize_vectors(vectors: np.ndarray) -> np.ndarray:
    arr = np.asarray(vectors, dtype="float32")
    if arr.ndim == 1:
        arr = arr.reshape(1, -1)
    norms = np.linalg.norm(arr, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return arr / norms


def generate_embeddings(texts: List[str]) -> np.ndarray:
    """Generate L2-normalized float32 embeddings so inner product equals cosine similarity."""
    if not texts:
        return np.zeros((0, 384), dtype="float32")

    model = _load_sentence_transformer()
    if model and model is not False:
        vectors = model.encode(texts, normalize_embeddings=True, convert_to_numpy=True)
        return np.asarray(vectors, dtype="float32")

    vectorizer = HashingVectorizer(n_features=384, alternate_sign=False, ngram_range=(1, 2))
    sparse_mat = vectorizer.transform(texts)
    return _normalize_vectors(sparse_mat.toarray())


def generate_single_embedding(text: str) -> np.ndarray:
    return generate_embeddings([text])[0]


class JobFaissStore:
    """Manages FAISS IndexFlatIP for cosine similarity search across job embeddings."""

    def __init__(self, index_path: str | None = None):
        self.index_path = Path(index_path or settings.FAISS_INDEX_PATH)
        self.index: faiss.IndexFlatIP | None = None
        self.pos_to_job_id: Dict[int, int] = {}
        self.dimension: int = 384

    def build_index(self, job_vectors: List[Tuple[int, List[float]]]) -> None:
        if not job_vectors:
            self.index = faiss.IndexFlatIP(self.dimension)
            self.pos_to_job_id = {}
            return

        first_vec = np.asarray(job_vectors[0][1], dtype="float32")
        self.dimension = int(first_vec.shape[0])
        matrix = np.vstack([np.asarray(vec, dtype="float32") for _, vec in job_vectors])
        matrix = _normalize_vectors(matrix)

        index = faiss.IndexFlatIP(self.dimension)
        index.add(matrix)

        self.index = index
        self.pos_to_job_id = {pos: job_id for pos, (job_id, _) in enumerate(job_vectors)}

        self.index_path.parent.mkdir(parents=True, exist_ok=True)
        faiss.write_index(index, str(self.index_path))

    def search(self, query_vector: np.ndarray, top_k: int = 10) -> List[Tuple[int, float]]:
        if self.index is None or self.index.ntotal == 0:
            return []

        q = _normalize_vectors(query_vector)
        k = min(top_k, self.index.ntotal)
        scores, indices = self.index.search(q, k)

        results: List[Tuple[int, float]] = []
        for pos, score in zip(indices[0], scores[0]):
            if pos == -1:
                continue
            job_id = self.pos_to_job_id.get(int(pos))
            if job_id is not None:
                results.append((job_id, float(score)))
        return results


faiss_store = JobFaissStore()
