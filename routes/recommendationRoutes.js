const express = require('express');
const router = express.Router();
const Movie = require('../models/Movie');
const Review = require('../models/Review');
const { getCollaborativeRecommendations } = require('../utils/recommendationEngine');
const auth = require('../middleware/authMiddleware');

/**
 * Content-Based Filtering Algorithm (Backend Version)
 */

const WEIGHTS = {
  genre: 0.25,
  language: 0.10,
  rating: 0.05,
  director: 0.15,
  cast: 0.30,
  releaseYear: 0.05,
  description: 0.10,
};

function jaccardSimilarity(arr1, arr2) {
  if (!arr1 || !arr2 || arr1.length === 0 || arr2.length === 0) return 0;
  const set1 = new Set(arr1.map(item => item.toLowerCase().trim()));
  const set2 = new Set(arr2.map(item => item.toLowerCase().trim()));
  const intersection = new Set([...set1].filter(x => set2.has(x)));
  const union = new Set([...set1, ...set2]);
  return intersection.size / union.size;
}

function genreSimilarity(movie1, movie2) {
  if (movie1.genre === movie2.genre) return 1.0;
  return 0;
}

function languageSimilarity(movie1, movie2) {
  if (!movie1.language || !movie2.language) return 0;
  if (movie1.language.toLowerCase().trim() === movie2.language.toLowerCase().trim()) return 1.0;
  return 0;
}

function descriptionSimilarity(movie1, movie2) {
  if (!movie1.description || !movie2.description) return 0;
  
  const cleanWords = (text) => 
    text.toLowerCase()
      .replace(/[^\w\s]/g, '')
      .split(/\s+/)
      .filter(word => word.length > 3);
  
  const words1 = cleanWords(movie1.description);
  const words2 = cleanWords(movie2.description);
  
  return jaccardSimilarity(words1, words2);
}

function directorSimilarity(movie1, movie2) {
  if (!movie1.director || !movie2.director) return 0;
  const director1 = movie1.director.toLowerCase().trim();
  const director2 = movie2.director.toLowerCase().trim();
  if (director1 === director2) return 1.0;
  const lastName1 = director1.split(' ').pop();
  const lastName2 = director2.split(' ').pop();
  if (lastName1 === lastName2) return 0.3;
  return 0;
}

function yearSimilarity(movie1, movie2) {
  if (!movie1.releaseYear || !movie2.releaseYear) return 0;
  const yearDiff = Math.abs(movie1.releaseYear - movie2.releaseYear);
  if (yearDiff === 0) return 1.0;
  if (yearDiff <= 2) return 0.8;
  if (yearDiff <= 5) return 0.6;
  if (yearDiff <= 10) return 0.4;
  if (yearDiff <= 20) return 0.2;
  return 0;
}

function ratingSimilarity(movie1, movie2) {
  if (!movie1.rating || !movie2.rating) return 0;
  const ratingDiff = Math.abs(movie1.rating - movie2.rating);
  if (ratingDiff === 0) return 1.0;
  if (ratingDiff <= 0.5) return 0.9;
  if (ratingDiff <= 1.0) return 0.7;
  if (ratingDiff <= 2.0) return 0.5;
  if (ratingDiff <= 3.0) return 0.3;
  return 0;
}

function castSimilarity(movie1, movie2) {
  if (!movie1.cast || !movie2.cast) return 0;
  
  const cast1 = movie1.cast.split(',').map(s => s.trim().toLowerCase());
  const cast2 = movie2.cast.split(',').map(s => s.trim().toLowerCase());
  
  const set1 = new Set(cast1);
  const set2 = new Set(cast2);
  
  const intersection = new Set([...set1].filter(x => set2.has(x)));
  
  // Use overlap coefficient instead of Jaccard for cast
  return intersection.size / Math.min(set1.size, set2.size);
}

function calculateSimilarity(targetMovie, candidateMovie) {
  if (targetMovie._id.toString() === candidateMovie._id.toString()) return 0;
  
  const genreScore = genreSimilarity(targetMovie, candidateMovie);
  const languageScore = languageSimilarity(targetMovie, candidateMovie);
  const ratingScore = ratingSimilarity(targetMovie, candidateMovie);
  const directorScore = directorSimilarity(targetMovie, candidateMovie);
  const castScore = castSimilarity(targetMovie, candidateMovie);
  const yearScore = yearSimilarity(targetMovie, candidateMovie);
  const descriptionScore = descriptionSimilarity(targetMovie, candidateMovie);
  
  const totalScore = 
    (genreScore * WEIGHTS.genre) +
    (languageScore * WEIGHTS.language) +
    (ratingScore * WEIGHTS.rating) +
    (directorScore * WEIGHTS.director) +
    (castScore * WEIGHTS.cast) +
    (yearScore * WEIGHTS.releaseYear) +
    (descriptionScore * WEIGHTS.description);
  
  return {
    score: totalScore,
    breakdown: {
      genre: genreScore,
      language: languageScore,
      rating: ratingScore,
      director: directorScore,
      cast: castScore,
      year: yearScore,
      description: descriptionScore
    }
  };
}

function getRecommendationReason(scores) {
  const reasons = [];
  if (scores.genre > 0.9) reasons.push('same genre');
  if (scores.language > 0.9) reasons.push('same language');
  if (scores.director > 0.9) reasons.push('same director');
  if (scores.year > 0.7) reasons.push('from same era');
  if (scores.rating > 0.7) reasons.push('similar rating');
  if (scores.cast > 0.1) reasons.push('shared cast');
  if (scores.description > 0.3) reasons.push('similar story');
  
  if (reasons.length === 0) return 'Similar characteristics';
  if (reasons.length === 1) return reasons[0];
  if (reasons.length === 2) return `${reasons[0]} and ${reasons[1]}`;
  return `${reasons.slice(0, -1).join(', ')}, and ${reasons[reasons.length - 1]}`;
}

// @route   GET /api/recommendations/:movieId
// @desc    Get content-based recommendations for a movie
// @access  Public
router.get('/:movieId', async (req, res) => {
  try {
    const { movieId } = req.params;
    const limit = parseInt(req.query.limit) || 6;
    
    // Get the target movie
    const targetMovie = await Movie.findById(movieId);
    if (!targetMovie) {
      return res.status(404).json({ message: 'Movie not found' });
    }
    
    // Get all other movies
    const allMovies = await Movie.find({ _id: { $ne: movieId } });
    
    // Calculate similarity scores
    const recommendations = allMovies
      .map(movie => {
        const similarity = calculateSimilarity(targetMovie, movie);
        return {
          movie: movie.toObject(),
          similarityScore: similarity.score,
          scoreBreakdown: similarity.breakdown
        };
      })
      .filter(item => item.similarityScore > 0)
      .sort((a, b) => b.similarityScore - a.similarityScore)
      .slice(0, limit);
    
    res.json({
      targetMovie: {
        id: targetMovie._id,
        title: targetMovie.title,
        genre: targetMovie.genre
      },
      recommendations: recommendations.map(item => ({
        title: item.movie.title,
        genre: item.movie.genre,
        rating: item.movie.rating,
        language: item.movie.language || 'English',
        similarityScore: item.similarityScore.toFixed(3),
        reason: getRecommendationReason(item.scoreBreakdown),
        _id: item.movie._id, // Keep _id for navigation
        imageUrl: item.movie.imageUrl // Keep imageUrl for UI
      })),
      algorithm: 'content-based-filtering'
    });
  } catch (error) {
    console.error('Recommendation error:', error);
    res.status(500).json({ message: error.message });
  }
});

// @route   GET /api/recommendations/similar/:movieId
// @desc    Get simple similar movies (for backward compatibility)
// @access  Public
router.get('/similar/:movieId', async (req, res) => {
  try {
    const targetMovie = await Movie.findById(req.params.movieId);
    if (!targetMovie) {
      return res.status(404).json({ message: 'Movie not found' });
    }
    
    const allMovies = await Movie.find({ _id: { $ne: req.params.movieId } });
    
    const recommendations = allMovies
      .map(movie => {
        const similarity = calculateSimilarity(targetMovie, movie);
        return {
          _id: movie._id,
          title: movie.title,
          genre: movie.genre,
          rating: movie.rating,
          language: movie.language || 'English',
          imageUrl: movie.imageUrl,
          similarityScore: similarity.score,
          reason: getRecommendationReason(similarity.breakdown)
        };
      })
      .filter(movie => movie.similarityScore > 0)
      .sort((a, b) => b.similarityScore - a.similarityScore)
      .slice(0, 6);
    
    res.json(recommendations);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   GET /api/recommendations/user/collaborative
 * @desc    Get user-based collaborative filtering recommendations
 * @access  Private
 */
router.get('/user/collaborative', auth, async (req, res) => {
  try {
    const userId = req.user.id; // From auth middleware

    // 1. Fetch all reviews with ratings
    const allReviews = await Review.find().select('user movie rating');
    
    if (allReviews.length === 0) {
      return res.json({
        recommendations: [],
        message: 'Not enough data for collaborative filtering'
      });
    }

    // 2. Get recommendations using our engine
    const recommendedMovieData = getCollaborativeRecommendations(userId, allReviews);

    if (recommendedMovieData.length === 0) {
      return res.json({
        recommendations: [],
        message: 'No recommendations found. Try rating more movies!'
      });
    }

    // 3. Fetch full movie details for the recommended IDs
    const movieIds = recommendedMovieData.slice(0, 6).map(item => item.movieId);
    const recommendedMovies = await Movie.find({ _id: { $in: movieIds } });

    // 4. Format the response
    const formattedRecommendations = recommendedMovieData
      .slice(0, 6)
      .map(rec => {
        const movie = recommendedMovies.find(m => m._id.toString() === rec.movieId);
        if (!movie) return null;
        
        return {
          _id: movie._id,
          title: movie.title,
          genre: movie.genre,
          rating: movie.rating,
          imageUrl: movie.imageUrl,
          score: rec.score.toFixed(2),
          reason: `Recommended based on similar users' preferences`
        };
      })
      .filter(item => item !== null);

    res.json({
      recommendations: formattedRecommendations,
      algorithm: 'user-based-collaborative-filtering'
    });

  } catch (error) {
    console.error('Collaborative filtering error:', error);
    res.status(500).json({ message: 'Error generating recommendations' });
  }
});

module.exports = router;