import { DataTypes, InferAttributes, InferCreationAttributes, Model, Optional } from "sequelize";
import db from ".";

interface CourseViewCreationAttributes extends Optional<InferCreationAttributes<CourseViewModel>, 'id' | 'user_id' | 'client_id' | 'ip_address' | 'user_agent' | 'source_category' | 'source_crawler' | 'source_reason' | 'source_version' | 'source_checked_at'> { }

class CourseViewModel extends Model<
	InferAttributes<CourseViewModel>,
	CourseViewCreationAttributes
>{
	declare id: number;
	declare course_id: number;
	declare user_id: number | null;
	declare client_id: string | null;
	declare ip_address: string | null;
	declare user_agent: string | null;
	declare source_category: "unknown" | "claimed_bot" | "verified_bot";
	declare source_crawler: string | null;
	declare source_reason: string;
	declare source_version: string | null;
	declare source_checked_at: Date | null;
	declare viewed_at?: Date;
}

CourseViewModel.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    course_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    client_id: {
      type: DataTypes.STRING(36),
      allowNull: true,
    },
    ip_address: {
      type: DataTypes.STRING(45),
      allowNull: true,
    },
    user_agent: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    source_category: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: "unknown",
    },
    source_crawler: {
      type: DataTypes.STRING(32),
      allowNull: true,
    },
    source_reason: {
      type: DataTypes.STRING(40),
      allowNull: false,
      defaultValue: "no_evidence",
    },
    source_version: {
      type: DataTypes.STRING(32),
      allowNull: true,
    },
    source_checked_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    viewed_at: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
    }
  },
  {
    sequelize: db.sequelize,
    tableName: "CourseViews",
    timestamps: true,
    createdAt: 'created_at',  // 映射到資料表中的 created_at
    updatedAt: 'updated_at',  // 映射到資料表中的 updated_at
    indexes: [
      {
        name: 'idx_course_client_viewed',
        fields: ['course_id', 'client_id', 'viewed_at'],
      },
    ],
  }
);

export default CourseViewModel;
