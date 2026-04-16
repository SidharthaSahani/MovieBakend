const express = require('express');
const router = express.Router();
const Review = require('../models/Review');
const Movie = require('../models/Movie');
const authMiddleware = require('../middleware/authMiddleware');

router.post('/', authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== 'user') {
      return res.status(403).json({ message: 'Only users can add reviews' });
    }

    const { movie, comment, rating } = req.body;
    const trimmedComment = comment?.trim();

    if (!movie || (!trimmedComment && !rating)) {
      return res.status(400).json({ message: 'Movie and either a rating or comment are required' });
    }

    if (rating && (rating < 1 || rating > 5)) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });
    }

    const movieExists = await Movie.findById(movie);
    if (!movieExists) {
      return res.status(404).json({ message: 'Movie not found' });
    }

    // Use findOneAndUpdate with upsert to allow updating rating or comment independently
    const updateData = {};
    if (rating) updateData.rating = rating;
    if (trimmedComment !== undefined) updateData.comment = trimmedComment;

    const review = await Review.findOneAndUpdate(
      { user: req.user.id, movie },
      { $set: updateData },
      { new: true, upsert: true, runValidators: true }
    );

    const populatedReview = await Review.findById(review._id)
      .populate('user', 'username')
      .select('user comment rating createdAt');

    res.status(201).json(populatedReview);
  } catch (error) {
    console.error('Add review error:', error);
    res.status(500).json({ message: 'Failed to save review/rating' });
  }
});

router.get('/:movieId', async (req, res) => {
  try {
    const reviews = await Review.find({ movie: req.params.movieId })
      .populate('user', 'username')
      .select('user comment rating createdAt')
      .sort({ createdAt: -1 });

    res.json(reviews);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch reviews' });
  }
});

module.exports = router;
