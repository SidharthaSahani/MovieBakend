const mongoose = require('mongoose');
const Movie = require('./models/Movie');
require('dotenv').config();

const movies = [
  {
    title: "Welcome",
    description: "A man falls in love but his girlfriend's brothers are dangerous gangsters.",
    genre: "Comedy",
    language: "Hindi",
    releaseYear: 2007,
    rating: 7.1,
    director: "Anees Bazmee",
    cast: "Akshay Kumar, Nana Patekar, Anil Kapoor",
    duration: 120,
    imageUrl: ""
  },
  {
    title: "Singh Is Kinng",
    description: "A happy-go-lucky man from a village goes to Australia to bring back a gangster.",
    genre: "Comedy",
    language: "Hindi",
    releaseYear: 2008,
    rating: 6.2,
    director: "Anees Bazmee",
    cast: "Akshay Kumar, Katrina Kaif",
    duration: 135,
    imageUrl: ""
  }
];

const seedDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("Connected to MongoDB");

    for (const movieData of movies) {
      const existing = await Movie.findOne({ title: movieData.title });
      if (!existing) {
        await Movie.create(movieData);
        console.log(`Added movie: ${movieData.title}`);
      } else {
        console.log(`Movie already exists: ${movieData.title}`);
      }
    }

    console.log("Seeding completed!");
    process.exit();
  } catch (error) {
    console.error("Seeding error:", error);
    process.exit(1);
  }
};

seedDB();
