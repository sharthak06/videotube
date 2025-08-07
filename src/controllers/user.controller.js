import { asyncHandler } from "../utils/asyncHandler.js"
import { ApiError } from "../utils/ApiError.js"
import { User } from "../models/user.model.js"
import { uploadOnCloudinary, deleteFromCloudinary } from "../utils/cloudinary.js"
import { ApiResponse } from "../utils/ApiResponse.js"

const registerUser = asyncHandler(async (req, res) => {
    const { fullName, email, username, password } = req.body;

    // Validation
    if ([fullName, username, password, email].some((field) => field?.trim() === "")) {
        throw new ApiError(400, "All fields are required");
    }

    // Check if user exists
    const existedUser = await User.findOne({
        $or: [{ username }, { email }]
    });

    if (existedUser) {
        throw new ApiError(409, "User with email or username already exists");
    }

    const avatarLocalPath = req.files?.avatar?.[0]?.path;
    const coverLocalPath = req.files?.coverImage?.[0]?.path;
    
    // Check for mandatory avatar file
    if (!avatarLocalPath) {
        throw new ApiError(400, "Avatar file is missing");
    }

    // Variables to hold uploaded file objects
    let avatar, coverImage;

    try {
        // Upload avatar - this is mandatory
        avatar = await uploadOnCloudinary(avatarLocalPath);
        if (!avatar) {
             throw new ApiError(500, "Failed to upload avatar to server");
        }

        // Upload cover image - this is optional
        if (coverLocalPath) {
            coverImage = await uploadOnCloudinary(coverLocalPath);
            if (!coverImage) {
                 // Even if cover image fails, we should proceed, but clean up the avatar
                 // This is a trade-off. We'll throw an error for simplicity.
                 // In a real app, you might want to log this and continue.
                 throw new ApiError(500, "Failed to upload cover image to server");
            }
        }
    } catch (error) {
        // If any upload fails, asyncHandler will catch this.
        // We ensure that the locally saved file is deleted inside `uploadOnCloudinary`.
        throw error; // Re-throw the error for the asyncHandler
    }

    const user = await User.create({
        fullName,
        avatar: avatar.url,
        coverImage: coverImage?.url || "", // Use optional chaining to prevent errors if coverImage is undefined
        email,
        password,
        username: username.toLowerCase()
    });

    const createdUser = await User.findById(user._id).select("-password -refreshToken");

    if (!createdUser) {
        // If user creation fails, we must delete the uploaded files from Cloudinary
        if (avatar) {
            await deleteFromCloudinary(avatar.public_id);
        }
        if (coverImage) {
            await deleteFromCloudinary(coverImage.public_id);
        }
        throw new ApiError(500, "Something went wrong while registering the user");
    }

    return res
        .status(201)
        .json(new ApiResponse(200, createdUser, "User registered successfully"));
});

export {
    registerUser
};