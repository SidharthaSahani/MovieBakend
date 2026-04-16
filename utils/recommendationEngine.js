/**
 * Simple User-Based Collaborative Filtering Engine
 */

/**
 * Calculates cosine similarity between two users based on their ratings
 * @param {Object} userARatings - Map of movie IDs to ratings for User A
 * @param {Object} userBRatings - Map of movie IDs to ratings for User B
 * @returns {number} Similarity score between 0 and 1
 */
function calculateCosineSimilarity(userARatings, userBRatings) {
  const movieIdsA = Object.keys(userARatings);
  const movieIdsB = Object.keys(userBRatings);
  
  // Find common movies rated by both users
  const commonMovies = movieIdsA.filter(id => movieIdsB.includes(id));
  
  if (commonMovies.length === 0) return 0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  // We calculate similarity using only common movies to handle sparse data better in a simple way
  // Or more accurately, we treat the ratings as vectors in a space of all movies
  
  // Dot product: sum(A_i * B_i)
  for (const movieId of commonMovies) {
    dotProduct += userARatings[movieId] * userBRatings[movieId];
  }

  // Norm A: sqrt(sum(A_i^2))
  for (const movieId of movieIdsA) {
    normA += Math.pow(userARatings[movieId], 2);
  }
  normA = Math.sqrt(normA);

  // Norm B: sqrt(sum(B_i^2))
  for (const movieId of movieIdsB) {
    normB += Math.pow(userBRatings[movieId], 2);
  }
  normB = Math.sqrt(normB);

  if (normA === 0 || normB === 0) return 0;

  return dotProduct / (normA * normB);
}

/**
 * Generates movie recommendations for a user
 * @param {string} targetUserId - ID of the user to get recommendations for
 * @param {Array} allRatings - Array of rating objects { user, movie, rating }
 * @returns {Array} List of recommended movie IDs with predicted interest scores
 */
function getCollaborativeRecommendations(targetUserId, allRatings) {
  // 1. Organize ratings by user
  const userRatingsMap = {};
  allRatings.forEach(r => {
    const userId = r.user.toString();
    const movieId = r.movie.toString();
    if (!userRatingsMap[userId]) userRatingsMap[userId] = {};
    // Ensure rating is a number and fallback to 3 if missing
    userRatingsMap[userId][movieId] = Number(r.rating) || 3;
  });

  const targetUserRatings = userRatingsMap[targetUserId];
  if (!targetUserRatings) return [];

  // 2. Calculate similarity with all other users
  const similarities = [];
  for (const userId in userRatingsMap) {
    if (userId === targetUserId) continue;

    const similarity = calculateCosineSimilarity(targetUserRatings, userRatingsMap[userId]);
    if (similarity > 0) {
      similarities.push({ userId, similarity });
    }
  }

  // Sort by similarity descending
  similarities.sort((a, b) => b.similarity - a.similarity);

  // 3. Find movies rated highly by similar users but not seen by target user
  const recommendations = {};
  const targetUserMovieIds = Object.keys(targetUserRatings);

  similarities.forEach(simUser => {
    const simUserRatings = userRatingsMap[simUser.userId];
    
    for (const movieId in simUserRatings) {
      // Only recommend movies the target user hasn't rated
      if (!targetUserMovieIds.includes(movieId)) {
        const rating = simUserRatings[movieId];
        
        // We only care about movies they liked (4 or 5 stars)
        if (rating >= 4) {
          if (!recommendations[movieId]) {
            recommendations[movieId] = {
              score: 0,
              count: 0,
              recommenders: []
            };
          }
          
          // Weighted score based on user similarity
          recommendations[movieId].score += rating * simUser.similarity;
          recommendations[movieId].count += 1;
        }
      }
    }
  });

  // 4. Format and sort recommendations
  return Object.keys(recommendations)
    .map(movieId => ({
      movieId,
      score: recommendations[movieId].score / (recommendations[movieId].count || 1),
      count: recommendations[movieId].count
    }))
    .sort((a, b) => b.score - a.score);
}

module.exports = {
  calculateCosineSimilarity,
  getCollaborativeRecommendations
};
